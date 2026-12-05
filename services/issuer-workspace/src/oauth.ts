import { timingSafeEqual } from "node:crypto";
import type { ProjectScope } from "./auth";
import { addColumn } from "./db";
import { sha256, WorkspaceError } from "./domain";
import { randomToken } from "./wallet";
import type { Workspace } from "./workspace";

export const OAUTH_SCOPES = ["project:read", "project:propose", "project:check"] as const satisfies readonly ProjectScope[];
export const CODE_TTL_MS = 2 * 60_000;
export const ACCESS_TOKEN_TTL_MS = 15 * 60_000;
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60_000;

const AUTH_METHODS = ["none", "client_secret_post", "client_secret_basic"] as const;
type AuthMethod = typeof AUTH_METHODS[number];
const GRANT_TYPES = ["authorization_code", "refresh_token"] as const;
type GrantType = typeof GRANT_TYPES[number];
type ClientRow = {
  clientId: string; secretHash: string | null; authMethod: AuthMethod; name: string; redirectUris: string; grantTypes: string;
};
type GrantRow = {
  id: string; clientId: string; issuerAddress: string; projectId: string; scopes: string; resource: string;
  createdAt: number; revokedAt: number | null;
};

export interface OAuthOptions {
  publicUrl: string;
  now?: () => number;
}

export type McpPrincipal = {
  kind: "mcp"; address: string; projectId: string; scopes: ProjectScope[]; grantId: string; clientId: string;
};

/** Error returned to the client as RFC 6749 JSON. */
export class OAuthError extends Error {
  constructor(readonly status: number, readonly error: string, description: string) {
    super(description);
  }
}

/** Authorization request error after the redirect URI is trusted: report it to the client by redirect. */
export class OAuthRedirectError extends Error {
  constructor(readonly redirectUri: string, readonly error: string, description: string, readonly state?: string) {
    super(description);
  }
  location(issuer: string) {
    const url = new URL(this.redirectUri);
    url.searchParams.set("error", this.error);
    url.searchParams.set("error_description", this.message);
    if (this.state !== undefined) url.searchParams.set("state", this.state);
    url.searchParams.set("iss", issuer);
    return url.href;
  }
}

export type AuthorizationRequest = {
  clientId: string; clientName: string; redirectUri: string; codeChallenge: string; state?: string;
  resource: string; requestedScopes: ProjectScope[];
};

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function validRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  const url = URL.parse(value);
  if (!url || url.hash || url.username || url.password) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
}

function optionalString(value: unknown, field: string, max = 512) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || value.length > max) throw new OAuthError(400, "invalid_request", `${field} is invalid`);
  return value;
}

function parseScopes(value: unknown): ProjectScope[] | null {
  if (value === undefined || value === "") return [...OAUTH_SCOPES];
  if (typeof value !== "string" || value.length > 200) return null;
  const scopes = [...new Set(value.split(" ").filter(Boolean))];
  if (!scopes.length || scopes.some(scope => !(OAUTH_SCOPES as readonly string[]).includes(scope))) return null;
  return scopes as ProjectScope[];
}

function equalSecret(a: string, b: string) {
  return timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
}

function pkceChallenge(verifier: string) {
  return new Bun.CryptoHasher("sha256").update(verifier).digest("base64url");
}

export class OAuthServer {
  readonly issuer: string;
  readonly resource: string;
  readonly resourceMetadataUrl: string;
  private readonly now: () => number;

  constructor(readonly workspace: Workspace, options: OAuthOptions) {
    this.issuer = new URL(options.publicUrl).origin;
    this.resource = `${this.issuer}/mcp`;
    this.resourceMetadataUrl = `${this.issuer}/.well-known/oauth-protected-resource/mcp`;
    this.now = options.now ?? Date.now;
    workspace.db.exec(`
      CREATE TABLE IF NOT EXISTS oauth_client (
        client_id TEXT PRIMARY KEY,
        secret_hash TEXT,
        auth_method TEXT NOT NULL CHECK (auth_method IN ('none', 'client_secret_post', 'client_secret_basic')),
        name TEXT NOT NULL,
        redirect_uris TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        grant_types TEXT NOT NULL DEFAULT '["authorization_code"]'
      );
      CREATE TABLE IF NOT EXISTS oauth_grant (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL REFERENCES oauth_client(client_id),
        issuer_address TEXT NOT NULL,
        project_id TEXT NOT NULL REFERENCES project(id),
        scopes TEXT NOT NULL,
        resource TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        revoked_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS oauth_grant_issuer ON oauth_grant(issuer_address);
      CREATE TABLE IF NOT EXISTS oauth_code (
        code_hash TEXT PRIMARY KEY,
        grant_id TEXT NOT NULL REFERENCES oauth_grant(id),
        redirect_uri TEXT NOT NULL,
        code_challenge TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS oauth_token (
        token_hash TEXT PRIMARY KEY,
        grant_id TEXT NOT NULL REFERENCES oauth_grant(id),
        kind TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
        issuer TEXT NOT NULL,
        audience TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        revoked_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS oauth_token_grant ON oauth_token(grant_id);
    `);
    addColumn(workspace.db, "oauth_client", "grant_types", `TEXT NOT NULL DEFAULT '["authorization_code"]'`);
  }

  private get db() {
    return this.workspace.db;
  }

  protectedResourceMetadata() {
    return {
      resource: this.resource,
      authorization_servers: [this.issuer],
      scopes_supported: OAUTH_SCOPES,
      bearer_methods_supported: ["header"],
      resource_name: "Licensr issuer workspace",
    };
  }

  authorizationServerMetadata() {
    return {
      issuer: this.issuer,
      authorization_endpoint: `${this.issuer}/oauth/authorize`,
      token_endpoint: `${this.issuer}/oauth/token`,
      registration_endpoint: `${this.issuer}/oauth/register`,
      scopes_supported: OAUTH_SCOPES,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: GRANT_TYPES,
      token_endpoint_auth_methods_supported: AUTH_METHODS,
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
    };
  }

  /** RFC 7591 dynamic client registration. Public clients use PKCE without a secret. */
  register(input: Record<string, unknown>) {
    const redirectUris = input.redirect_uris;
    if (!Array.isArray(redirectUris) || !redirectUris.length || redirectUris.length > 10 || !redirectUris.every(validRedirectUri)) {
      throw new OAuthError(400, "invalid_redirect_uri", "redirect_uris must list 1 to 10 HTTPS or loopback HTTP URLs without fragments");
    }
    const method = (input.token_endpoint_auth_method ?? "none") as AuthMethod;
    if (!AUTH_METHODS.includes(method)) throw new OAuthError(400, "invalid_client_metadata", "Unsupported token_endpoint_auth_method");
    const requestedGrants = input.grant_types ?? ["authorization_code"];
    if (!Array.isArray(requestedGrants) || !requestedGrants.length || !requestedGrants.every(type => GRANT_TYPES.includes(type))) {
      throw new OAuthError(400, "invalid_client_metadata", "grant_types must list authorization_code and optionally refresh_token");
    }
    // refresh_token alone is useless: tokens are only obtained through the authorization code flow.
    if (!requestedGrants.includes("authorization_code")) {
      throw new OAuthError(400, "invalid_client_metadata", "grant_types must include authorization_code");
    }
    const grantTypes = GRANT_TYPES.filter(type => requestedGrants.includes(type));
    const responseTypes = input.response_types ?? ["code"];
    if (!Array.isArray(responseTypes) || !responseTypes.length || !responseTypes.every(type => type === "code")) {
      throw new OAuthError(400, "invalid_client_metadata", "response_types must be [\"code\"]");
    }
    const name = input.client_name === undefined ? "MCP client" : input.client_name;
    if (typeof name !== "string" || !name.trim() || name.length > 200) throw new OAuthError(400, "invalid_client_metadata", "client_name is invalid");
    const clientId = crypto.randomUUID();
    const secret = method === "none" ? null : randomToken();
    const issuedAt = this.now();
    this.db.query(`INSERT INTO oauth_client (client_id, secret_hash, auth_method, name, redirect_uris, created_at, grant_types)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(clientId, secret ? sha256(secret) : null, method, name.trim(), JSON.stringify(redirectUris),
      issuedAt, JSON.stringify(grantTypes));
    return {
      client_id: clientId,
      client_id_issued_at: Math.floor(issuedAt / 1000),
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_name: name.trim(),
      redirect_uris: redirectUris,
      token_endpoint_auth_method: method,
      grant_types: grantTypes,
      response_types: ["code"],
    };
  }

  private client(clientId: string | undefined) {
    if (!clientId || clientId.length > 100) return null;
    return this.db.query<ClientRow, [string]>(`SELECT client_id AS clientId, secret_hash AS secretHash, auth_method AS authMethod,
      name, redirect_uris AS redirectUris, grant_types AS grantTypes FROM oauth_client WHERE client_id = ?`).get(clientId);
  }

  /**
   * Validates an authorization request. Errors before the redirect URI is trusted are thrown as OAuthError
   * (rendered to the user); later errors are OAuthRedirectError.
   */
  authorizationRequest(params: Record<string, unknown>): AuthorizationRequest {
    const clientId = optionalString(params.client_id, "client_id", 100);
    const client = this.client(clientId);
    if (!client) throw new OAuthError(400, "invalid_client", "Unknown client_id");
    const redirectUri = optionalString(params.redirect_uri, "redirect_uri", 2048);
    if (!redirectUri || !(JSON.parse(client.redirectUris) as string[]).includes(redirectUri)) {
      throw new OAuthError(400, "invalid_request", "redirect_uri must exactly match a registered redirect URI");
    }
    const state = optionalString(params.state, "state", 1024);
    const fail = (error: string, message: string): never => {
      throw new OAuthRedirectError(redirectUri, error, message, state);
    };
    if (params.response_type !== "code") fail("unsupported_response_type", "response_type must be code");
    if (params.code_challenge_method !== "S256") fail("invalid_request", "code_challenge_method must be S256");
    const codeChallenge = params.code_challenge;
    if (typeof codeChallenge !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) fail("invalid_request", "code_challenge must be a S256 PKCE challenge");
    const resource = params.resource === undefined || params.resource === "" ? this.resource : params.resource;
    if (resource !== this.resource) fail("invalid_target", `resource must be ${this.resource}`);
    const requestedScopes = parseScopes(params.scope);
    if (!requestedScopes) fail("invalid_scope", `Supported scopes: ${OAUTH_SCOPES.join(" ")}`);
    return {
      clientId: client.clientId, clientName: client.name, redirectUri, codeChallenge: codeChallenge as string, state,
      resource: resource as string, requestedScopes: requestedScopes!,
    };
  }

  /** Issues a one-time authorization code after the issuer approves a project and scopes on the consent page. */
  approve(address: string, request: AuthorizationRequest, projectId: unknown, scopesInput: unknown) {
    if (typeof projectId !== "string" || projectId.length > 100) throw new WorkspaceError(400, "invalid_input", "projectId is required");
    if (!Array.isArray(scopesInput) || !scopesInput.length || scopesInput.some(scope => !request.requestedScopes.includes(scope))) {
      throw new WorkspaceError(400, "invalid_input", `Choose at least one of the requested scopes: ${request.requestedScopes.join(" ")}`);
    }
    // Throws 403 before approval and 404 for a project the issuer does not own.
    this.workspace.requireProject(address, projectId);
    const scopes = OAUTH_SCOPES.filter(scope => scopesInput.includes(scope));
    const grantId = crypto.randomUUID();
    const code = randomToken();
    const now = this.now();
    this.db.transaction(() => {
      this.db.query(`INSERT INTO oauth_grant (id, client_id, issuer_address, project_id, scopes, resource, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(grantId, request.clientId, address, projectId, JSON.stringify(scopes), request.resource, now);
      this.db.query(`INSERT INTO oauth_code (code_hash, grant_id, redirect_uri, code_challenge, expires_at)
        VALUES (?, ?, ?, ?, ?)`).run(sha256(code), grantId, request.redirectUri, request.codeChallenge, now + CODE_TTL_MS);
    }).immediate();
    const url = new URL(request.redirectUri);
    url.searchParams.set("code", code);
    if (request.state !== undefined) url.searchParams.set("state", request.state);
    url.searchParams.set("iss", this.issuer);
    return url.href;
  }

  deny(request: AuthorizationRequest) {
    return new OAuthRedirectError(request.redirectUri, "access_denied", "The issuer denied access", request.state).location(this.issuer);
  }

  private authenticateClient(req: Request, params: URLSearchParams) {
    let clientId = params.get("client_id") ?? undefined;
    let secret = params.get("client_secret") ?? undefined;
    let method: AuthMethod = secret === undefined ? "none" : "client_secret_post";
    const header = req.headers.get("authorization");
    if (header?.startsWith("Basic ")) {
      const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
      const index = decoded.indexOf(":");
      let basicId: string;
      try {
        if (index < 0) throw new Error("missing separator");
        basicId = decodeURIComponent(decoded.slice(0, index));
        secret = decodeURIComponent(decoded.slice(index + 1));
      } catch {
        throw new OAuthError(401, "invalid_client", "Malformed client credentials");
      }
      if (clientId !== undefined && clientId !== basicId) throw new OAuthError(401, "invalid_client", "Conflicting client credentials");
      clientId = basicId;
      method = "client_secret_basic";
    }
    const client = this.client(clientId);
    if (!client) throw new OAuthError(401, "invalid_client", "Client authentication failed");
    if (client.authMethod === "none") {
      if (method !== "none") throw new OAuthError(401, "invalid_client", "This public client has no secret");
    } else if (method !== client.authMethod || !secret || !client.secretHash || !equalSecret(sha256(secret), client.secretHash)) {
      throw new OAuthError(401, "invalid_client", "Client authentication failed");
    }
    return client;
  }

  private grant(id: string) {
    return this.db.query<GrantRow, [string]>(`SELECT id, client_id AS clientId, issuer_address AS issuerAddress,
      project_id AS projectId, scopes, resource, created_at AS createdAt, revoked_at AS revokedAt FROM oauth_grant WHERE id = ?`).get(id);
  }

  private revokeGrantTokens(grantId: string) {
    const now = this.now();
    this.db.query("UPDATE oauth_grant SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(now, grantId);
    this.db.query("UPDATE oauth_token SET revoked_at = ? WHERE grant_id = ? AND revoked_at IS NULL").run(now, grantId);
  }

  /**
   * Issues an access token for the grant, and a refresh token when the client registered the refresh_token grant.
   * `audience` is exposed for tests of audience checks.
   */
  issueTokens(grant: GrantRow, options: { refresh: boolean; audience?: string }) {
    const audience = options.audience ?? grant.resource;
    const access = randomToken();
    const refresh = options.refresh ? randomToken() : null;
    const now = this.now();
    const insert = this.db.query(`INSERT INTO oauth_token (token_hash, grant_id, kind, issuer, audience, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    insert.run(sha256(access), grant.id, "access", this.issuer, audience, now + ACCESS_TOKEN_TTL_MS, now);
    if (refresh) insert.run(sha256(refresh), grant.id, "refresh", this.issuer, audience, now + REFRESH_TOKEN_TTL_MS, now);
    return {
      access_token: access,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_MS / 1000,
      ...(refresh ? { refresh_token: refresh } : {}),
      scope: (JSON.parse(grant.scopes) as string[]).join(" "),
    };
  }

  /** Token endpoint: authorization_code with PKCE S256, and refresh_token with rotation. */
  token(req: Request, params: URLSearchParams) {
    const client = this.authenticateClient(req, params);
    const clientGrants = JSON.parse(client.grantTypes) as GrantType[];
    const refreshAllowed = clientGrants.includes("refresh_token");
    const grantType = params.get("grant_type");
    const resource = params.get("resource");
    const now = this.now();
    // Failures are returned from the transaction, so replay revocations are committed.
    type Outcome = { tokens: ReturnType<OAuthServer["issueTokens"]> } | { error: OAuthError };
    const invalidGrant = (message: string): Outcome => ({ error: new OAuthError(400, "invalid_grant", message) });
    const checkGrant = (grant: GrantRow): Outcome | null => {
      if (resource !== null && resource !== grant.resource) {
        return { error: new OAuthError(400, "invalid_target", "resource does not match the authorization") };
      }
      try {
        this.workspace.requireApproved(grant.issuerAddress);
      } catch {
        return invalidGrant("Issuer approval is required");
      }
      return null;
    };
    let outcome: Outcome;
    if (grantType === "authorization_code") {
      const code = params.get("code");
      const redirectUri = params.get("redirect_uri");
      const verifier = params.get("code_verifier");
      if (!code || !redirectUri || !verifier) throw new OAuthError(400, "invalid_request", "code, redirect_uri and code_verifier are required");
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw new OAuthError(400, "invalid_request", "code_verifier is malformed");
      outcome = this.db.transaction((): Outcome => {
        const row = this.db.query<{ grantId: string; redirectUri: string; codeChallenge: string; expiresAt: number; usedAt: number | null }, [string]>(
          `SELECT grant_id AS grantId, redirect_uri AS redirectUri, code_challenge AS codeChallenge, expires_at AS expiresAt,
          used_at AS usedAt FROM oauth_code WHERE code_hash = ?`).get(sha256(code));
        if (!row) return invalidGrant("Unknown authorization code");
        const grant = this.grant(row.grantId);
        // Binding checks come first: a party that only knows the code cannot spend it or revoke the grant.
        if (!grant || grant.clientId !== client.clientId) return invalidGrant("The code was issued to another client");
        if (row.redirectUri !== redirectUri) return invalidGrant("redirect_uri does not match the authorization request");
        if (!equalSecret(pkceChallenge(verifier), row.codeChallenge)) return invalidGrant("PKCE verification failed");
        if (row.usedAt !== null) {
          // A confirmed replay by the legitimate client revokes everything issued from the code.
          this.revokeGrantTokens(row.grantId);
          return invalidGrant("The authorization code has already been used");
        }
        if (grant.revokedAt !== null) return invalidGrant("The authorization was revoked");
        if (row.expiresAt <= now) return invalidGrant("The authorization code has expired");
        const failed = checkGrant(grant);
        if (failed) return failed;
        const spent = this.db.query("UPDATE oauth_code SET used_at = ? WHERE code_hash = ? AND used_at IS NULL").run(now, sha256(code));
        if (spent.changes !== 1) return invalidGrant("The authorization code has already been used");
        return { tokens: this.issueTokens(grant, { refresh: refreshAllowed }) };
      }).immediate();
    } else if (grantType === "refresh_token") {
      if (!refreshAllowed) throw new OAuthError(400, "unauthorized_client", "This client is not registered for the refresh_token grant");
      const refresh = params.get("refresh_token");
      if (!refresh) throw new OAuthError(400, "invalid_request", "refresh_token is required");
      const scope = params.get("scope");
      outcome = this.db.transaction((): Outcome => {
        const row = this.db.query<{ grantId: string; expiresAt: number; revokedAt: number | null }, [string]>(
          `SELECT grant_id AS grantId, expires_at AS expiresAt, revoked_at AS revokedAt FROM oauth_token
          WHERE token_hash = ? AND kind = 'refresh'`).get(sha256(refresh));
        if (!row) return invalidGrant("Unknown refresh token");
        const grant = this.grant(row.grantId);
        if (!grant || grant.clientId !== client.clientId) return invalidGrant("The refresh token was issued to another client");
        if (row.revokedAt !== null) {
          // Reuse of a rotated refresh token revokes the whole authorization.
          this.revokeGrantTokens(grant.id);
          return invalidGrant("The refresh token is no longer valid");
        }
        if (grant.revokedAt !== null || row.expiresAt <= now) return invalidGrant("The refresh token is no longer valid");
        if (scope !== null) {
          // Narrowing is not supported: a refresh returns exactly the granted scopes or fails.
          const granted = new Set(JSON.parse(grant.scopes) as string[]);
          const requested = new Set(scope.split(" ").filter(Boolean));
          if (requested.size !== granted.size || [...requested].some(item => !granted.has(item))) {
            return { error: new OAuthError(400, "invalid_scope", `scope must equal the granted scope: ${[...granted].join(" ")}`) };
          }
        }
        const failed = checkGrant(grant);
        if (failed) return failed;
        this.db.query("UPDATE oauth_token SET revoked_at = ? WHERE token_hash = ?").run(now, sha256(refresh));
        return { tokens: this.issueTokens(grant, { refresh: true }) };
      }).immediate();
    } else {
      throw new OAuthError(400, "unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
    }
    if ("error" in outcome) throw outcome.error;
    return outcome.tokens;
  }

  /** Validates a bearer token for this MCP resource: expiry, issuer, audience and revocation. */
  verifyAccessToken(token: string): McpPrincipal | null {
    if (!token || token.length > 200) return null;
    const row = this.db.query<GrantRow & { issuer: string; audience: string; expiresAt: number; tokenRevokedAt: number | null }, [string]>(
      `SELECT g.id, g.client_id AS clientId, g.issuer_address AS issuerAddress, g.project_id AS projectId, g.scopes,
      g.resource, g.created_at AS createdAt, g.revoked_at AS revokedAt, t.issuer, t.audience, t.expires_at AS expiresAt,
      t.revoked_at AS tokenRevokedAt FROM oauth_token t JOIN oauth_grant g ON g.id = t.grant_id
      WHERE t.token_hash = ? AND t.kind = 'access'`).get(sha256(token));
    if (!row || row.tokenRevokedAt !== null || row.revokedAt !== null) return null;
    if (row.expiresAt <= this.now() || row.issuer !== this.issuer || row.audience !== this.resource) return null;
    return {
      kind: "mcp", address: row.issuerAddress, projectId: row.projectId, scopes: JSON.parse(row.scopes),
      grantId: row.id, clientId: row.clientId,
    };
  }

  grants(address: string) {
    return this.db.query<{ id: string; clientName: string; projectId: string; projectName: string; scopes: string; createdAt: number; revokedAt: number | null }, [string]>(
      `SELECT g.id, c.name AS clientName, g.project_id AS projectId, p.name AS projectName, g.scopes,
      g.created_at AS createdAt, g.revoked_at AS revokedAt FROM oauth_grant g
      JOIN oauth_client c ON c.client_id = g.client_id JOIN project p ON p.id = g.project_id
      WHERE g.issuer_address = ? ORDER BY g.rowid DESC`).all(address)
      .map(row => ({
        ...row, scopes: JSON.parse(row.scopes) as string[], createdAt: new Date(row.createdAt).toISOString(),
        revokedAt: row.revokedAt === null ? null : new Date(row.revokedAt).toISOString(),
      }));
  }

  /** Revokes an issuer's MCP authorization and every token issued from it. */
  revoke(address: string, grantId: string) {
    const grant = this.grant(grantId);
    if (!grant || grant.issuerAddress !== address) throw new WorkspaceError(404, "not_found", "Authorization not found");
    this.db.transaction(() => this.revokeGrantTokens(grantId)).immediate();
    return this.grants(address).find(item => item.id === grantId)!;
  }

  /** Test and integration helper: look up the stored grant behind an access token. */
  grantFor(principal: McpPrincipal) {
    return this.grant(principal.grantId)!;
  }
}
