import type { IssuerPrincipal } from "./auth";
import type { Certification } from "./certification";
import { fields, invalid, WorkspaceError } from "./domain";
import { handleMcp } from "./mcp";
import { OAuthError, OAuthRedirectError, OAuthServer } from "./oauth";
import { accreditationPage, adminPage, consentPage, errorPage, loginPage, masterPage } from "./pages";
import { body, createApp, json, mediaType, utf8 } from "./server";
import { WalletAuth } from "./wallet";
import type { Workspace } from "./workspace";

export interface ServiceConfig {
  /** Public origin, e.g. https://licensr.example. SIWE domain, OAuth issuer and MCP resource derive from it. */
  publicUrl: string;
  siteUrl?: string;
  adminAddresses?: readonly string[];
  /** Development only: accept `x-issuer-address` when no wallet session is present. */
  devAuth?: boolean;
  /** Test only: static admin bearer token. */
  adminToken?: string;
  /** Use the last X-Forwarded-For entry as the client IP. Enable only behind a proxy that sets it. */
  trustProxy?: boolean;
  /** Package accreditation and Master Certificate issuance (src/certification.ts). */
  certification?: Certification;
  now?: () => number;
}

/** Bun's server handle, used for the client socket address. */
export type ClientAddressSource = { requestIP(req: Request): { address: string } | null };

/** Requests per minute and client IP for the public, unauthenticated write endpoints. */
export const RATE_LIMITS = { register: 5, nonce: 20, password: 10 } as const;
const RATE_WINDOW_MS = 60_000;
const MAX_BUCKETS = 50_000;

/**
 * Fixed-window counters per key. When the table is full, only expired windows are dropped; live counters are kept
 * and new keys are refused until a window expires, so a flood of addresses cannot reset exhausted limits.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  private nextPruneAt = 0;
  private earliestReset = 0;

  constructor(private readonly now: () => number, private readonly capacity = MAX_BUCKETS, private readonly windowMs = RATE_WINDOW_MS) {}

  /** Counts one request. Returns the seconds to wait when the limit or the table is exhausted, otherwise null. */
  take(key: string, limit: number) {
    const now = this.now();
    const wait = (until: number) => Math.max(1, Math.ceil((until - now) / 1000));
    let bucket = this.buckets.get(key);
    if (!bucket && this.buckets.size >= this.capacity) {
      if (now >= this.nextPruneAt || now >= this.earliestReset) {
        // Bounded cost under load: prune at most once per second unless a known window has expired.
        this.nextPruneAt = now + 1000;
        this.earliestReset = Infinity;
        for (const [entry, item] of this.buckets) {
          if (item.resetAt <= now) this.buckets.delete(entry);
          else this.earliestReset = Math.min(this.earliestReset, item.resetAt);
        }
      }
      if (this.buckets.size >= this.capacity) return wait(this.earliestReset);
    }
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= limit) return wait(bucket.resetAt);
    bucket.count += 1;
    return null;
  }
}

const FORM_LIMIT = 16_000;
const CORS_PATHS = ["/oauth/token", "/oauth/register"];
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id",
  "Access-Control-Expose-Headers": "www-authenticate, mcp-session-id, mcp-protocol-version",
  "Access-Control-Max-Age": "600",
};

function withHeaders(response: Response, headers: Record<string, string>) {
  const merged = new Headers(response.headers);
  for (const [name, value] of Object.entries(headers)) merged.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
}

function oauthJson(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", Pragma: "no-cache", ...headers } });
}

function oauthError(error: OAuthError) {
  return oauthJson({ error: error.error, error_description: error.message }, error.status);
}

async function formParams(req: Request) {
  if (mediaType(req) !== "application/x-www-form-urlencoded") {
    throw new OAuthError(400, "invalid_request", "Expected Content-Type: application/x-www-form-urlencoded");
  }
  const params = new URLSearchParams(await utf8(req, FORM_LIMIT));
  for (const key of new Set(params.keys())) {
    if (params.getAll(key).length > 1) throw new OAuthError(400, "invalid_request", `Repeated parameter: ${key}`);
  }
  return params;
}

async function clientMetadata(req: Request) {
  const fail = () => new OAuthError(400, "invalid_client_metadata", "Client metadata must be a JSON object");
  if (mediaType(req) !== "application/json") throw fail();
  let data: unknown;
  try {
    data = JSON.parse(await utf8(req, FORM_LIMIT));
  } catch {
    throw fail();
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw fail();
  return data as Record<string, unknown>;
}

function stringParams(data: Record<string, unknown>, keys: readonly string[]) {
  const params: Record<string, string> = {};
  for (const key of keys) {
    const value = data[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string") invalid(`${key} must be a string`);
    params[key] = value;
  }
  return params;
}

const AUTHORIZE_PARAMS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"] as const;

export function createService(workspace: Workspace, config: ServiceConfig) {
  const wallet = new WalletAuth(workspace.db, { publicUrl: config.publicUrl, adminAddresses: config.adminAddresses, now: config.now });
  const oauth = new OAuthServer(workspace, { publicUrl: config.publicUrl, now: config.now });
  const origin = wallet.origin;
  const limiter = new RateLimiter(config.now ?? Date.now);

  const clientIp = (req: Request, server?: ClientAddressSource) => {
    if (config.trustProxy) {
      const forwarded = req.headers.get("x-forwarded-for")?.split(",").map(entry => entry.trim()).filter(Boolean).at(-1);
      if (forwarded) return forwarded;
    }
    return server?.requestIP(req)?.address ?? "unknown";
  };

  const rateLimited = (route: keyof typeof RATE_LIMITS, ip: string) => {
    const retryAfter = limiter.take(`${route}:${ip}`, RATE_LIMITS[route]);
    if (retryAfter === null) return null;
    const message = "Too many requests, try again later";
    const data = route === "register"
      ? { error: "rate_limited", error_description: message }
      : { error: { code: "rate_limited", message } };
    return oauthJson(data, 429, { "Retry-After": String(retryAfter) });
  };

  const resolveIssuer = (req: Request): IssuerPrincipal | null => {
    const principal = wallet.resolveIssuer(req);
    if (principal || !config.devAuth) return principal;
    const address = req.headers.get("x-issuer-address");
    return address ? { kind: "human", address } : null;
  };
  const core = createApp(workspace, { resolveIssuer, resolveAdmin: wallet.resolveAdmin, adminToken: config.adminToken }, config.certification, config.siteUrl);

  const requireSession = (req: Request) => {
    const session = wallet.session(req);
    if (!session) throw new WorkspaceError(401, "issuer_auth_required", "Sign in with your wallet first");
    return session;
  };

  async function authRoute(req: Request, path: string, ip: string) {
    if (path === "/auth/nonce" && req.method === "POST") {
      const limited = rateLimited("nonce", ip);
      if (limited) return limited;
      const data = await body(req);
      fields(data, "address");
      return json(wallet.challenge(data.address));
    }
    if (path === "/auth/verify" && req.method === "POST") {
      const data = await body(req);
      fields(data, "message", "signature");
      const { token, session } = await wallet.verify(data.message, data.signature);
      return withHeaders(json(session), { "Set-Cookie": wallet.sessionCookie(token) });
    }
    if (path === "/auth/password" && req.method === "POST") {
      const limited = rateLimited("password", ip);
      if (limited) return limited;
      const data = await body(req, 4096);
      fields(data, "username", "password");
      const { token, session } = await wallet.passwordSignIn(data.username, data.password);
      return withHeaders(json(session), { "Set-Cookie": wallet.sessionCookie(token) });
    }
    if (path === "/auth/password" && req.method === "PUT") {
      const data = await body(req, 4096);
      fields(data, "username", "password");
      return json(await wallet.setPassword(req, data.username, data.password));
    }
    if (path === "/auth/session" && req.method === "GET") return json(requireSession(req));
    if (path === "/auth/logout" && req.method === "POST") {
      wallet.logout(req);
      return withHeaders(json({ status: "signed_out" }), { "Set-Cookie": wallet.clearCookie() });
    }
    return null;
  }

  async function authorize(req: Request, url: URL) {
    if (req.method === "GET") {
      const params = Object.fromEntries(AUTHORIZE_PARAMS.flatMap(key => {
        const value = url.searchParams.get(key);
        return value === null ? [] : [[key, value]];
      }));
      try {
        return consentPage(oauth.authorizationRequest(params), params);
      } catch (error) {
        // The user has not seen or approved this client yet, so errors stay on this page instead of redirecting
        // to a callback that anyone could register through DCR (RFC 9700, section 4.11.2).
        if (error instanceof OAuthRedirectError || error instanceof OAuthError) {
          return errorPage(`${error.error}: ${error.message}. Return to the application and start the connection again.`);
        }
        throw error;
      }
    }
    if (req.method !== "POST") return null;
    const session = requireSession(req);
    const data = await body(req);
    fields(data, ...AUTHORIZE_PARAMS, "projectId", "scopes", "decision");
    try {
      const request = oauth.authorizationRequest(stringParams(data, AUTHORIZE_PARAMS));
      if (data.decision === "deny") return json({ redirect: oauth.deny(request) });
      if (data.decision !== "approve") invalid("decision must be approve or deny");
      return json({ redirect: oauth.approve(session.address, request, data.projectId, data.scopes) });
    } catch (error) {
      if (error instanceof OAuthRedirectError) return json({ redirect: error.location(oauth.issuer) });
      if (error instanceof OAuthError) return json({ error: { code: error.error, message: error.message } }, error.status);
      throw error;
    }
  }

  async function mcp(req: Request) {
    if (req.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    const token = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(req.headers.get("authorization") ?? "")?.[1];
    const principal = token ? oauth.verifyAccessToken(token) : null;
    if (!principal) {
      const challenge = `Bearer resource_metadata="${oauth.resourceMetadataUrl}"${token ? ', error="invalid_token"' : ""}`;
      return oauthJson({ error: "invalid_token", error_description: "A valid Licensr MCP access token is required" }, 401,
        { "WWW-Authenticate": challenge });
    }
    // Check approval and ownership even for calls that do not reach a project tool.
    workspace.requireApproved(principal.address);
    workspace.requireProject(principal.address, principal.projectId);
    return handleMcp(req, workspace, principal);
  }

  async function route(req: Request, url: URL, ip: string): Promise<Response | null> {
    const path = url.pathname;
    if (req.method === "GET" && path === "/login") return loginPage();
    if (req.method === "GET" && path === "/admin") return adminPage();
    if (req.method === "GET" && path === "/admin/accreditation") return accreditationPage();
    if (req.method === "GET" && path === "/master") return masterPage();
    if (path.startsWith("/auth/")) return authRoute(req, path, ip);
    if (req.method === "GET" && (path === "/.well-known/oauth-protected-resource" || path === "/.well-known/oauth-protected-resource/mcp")) {
      return oauthJson(oauth.protectedResourceMetadata());
    }
    if (req.method === "GET" && path === "/.well-known/oauth-authorization-server") return oauthJson(oauth.authorizationServerMetadata());
    if (path === "/oauth/register" && req.method === "POST") {
      return rateLimited("register", ip) ?? oauthJson(oauth.register(await clientMetadata(req)), 201);
    }
    if (path === "/oauth/token" && req.method === "POST") return oauthJson(oauth.token(req, await formParams(req)));
    if (path === "/oauth/authorize") return authorize(req, url);
    if (path === "/oauth/grants" && req.method === "GET") return json(oauth.grants(requireSession(req).address));
    const revoke = /^\/oauth\/grants\/([A-Za-z0-9-]{1,100})\/revoke$/.exec(path);
    if (revoke && req.method === "POST") {
      const session = requireSession(req);
      fields(await body(req));
      return json(oauth.revoke(session.address, revoke[1]));
    }
    if (path === "/mcp") return mcp(req);
    return null;
  }

  async function fetch(req: Request, server?: ClientAddressSource): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/public/")) return core(req);
    const requestOrigin = req.headers.get("origin");
    if (url.pathname === "/mcp") {
      // Streamable HTTP security: reject browser requests from untrusted origins before the SDK or a preflight.
      // Server-side MCP clients send no Origin and are unaffected. No CORS is offered for /mcp.
      if (requestOrigin !== null && requestOrigin !== origin) {
        return json({ error: { code: "origin_mismatch", message: "This origin may not call the MCP endpoint" } }, 403);
      }
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { Allow: "POST, OPTIONS" } });
    }
    const cors = CORS_PATHS.includes(url.pathname) || url.pathname.startsWith("/.well-known/");
    if (cors && req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    let response: Response;
    try {
      // Cookie-authenticated writes must come from this origin. Bearer and client endpoints are exempt.
      const unsafe = !["GET", "HEAD", "OPTIONS"].includes(req.method);
      if (unsafe && !cors && requestOrigin !== null && requestOrigin !== origin) {
        throw new WorkspaceError(403, "origin_mismatch", "Cross-origin requests are not allowed");
      }
      const handled = await route(req, url, clientIp(req, server));
      if (handled) {
        response = handled;
      } else {
        // The core compares raw upload origins with the request URL; behind a TLS proxy use the public origin.
        response = await core(url.origin === origin ? req : new Request(`${origin}${url.pathname}${url.search}`, req));
      }
    } catch (error) {
      if (error instanceof OAuthError) response = oauthError(error);
      else if (error instanceof WorkspaceError) response = json({ error: { code: error.code, message: error.message } }, error.status);
      else {
        console.error("Service request failed", error instanceof Error ? error.name : "unknown");
        response = json({ error: { code: "internal_error", message: "Request failed" } }, 500);
      }
    }
    return cors ? withHeaders(response, CORS_HEADERS) : response;
  }

  return { fetch, wallet, oauth, core };
}
