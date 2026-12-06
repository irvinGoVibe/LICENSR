import { describe, expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { ACCESS_TOKEN_TTL_MS, CODE_TTL_MS } from "../src/oauth";
import { RateLimiter } from "../src/service";
import { randomToken } from "../src/wallet";
import { approveIssuer, login, newAccount, PUBLIC_URL, setupService, type TestService } from "./helpers";

const REDIRECT = "https://client.test/callback";
const RESOURCE = `${PUBLIC_URL}/mcp`;

function pkce() {
  const verifier = randomToken(32);
  return { verifier, challenge: new Bun.CryptoHasher("sha256").update(verifier).digest("base64url") };
}

async function approvedProject(t: TestService) {
  const account = newAccount();
  const address = approveIssuer(t.workspace, account.address);
  const projectId = t.workspace.createProject(address, "Spend checks").id;
  return { account, address, projectId, cookie: await login(t, account) };
}

async function register(t: TestService, metadata: Record<string, unknown> = {}) {
  const response = await t.call("/oauth/register", {
    data: { client_name: "Test client", redirect_uris: [REDIRECT], grant_types: ["authorization_code", "refresh_token"], ...metadata },
  });
  expect(response.status).toBe(201);
  return await response.json() as { client_id: string; client_secret?: string };
}

function authorizeParams(clientId: string, challenge: string, extra: Record<string, string> = {}) {
  return {
    response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: challenge,
    code_challenge_method: "S256", state: "state-1", resource: RESOURCE, scope: "project:read project:propose project:check", ...extra,
  };
}

async function consent(t: TestService, cookie: string, params: Record<string, string>, projectId: string, scopes: string[]) {
  const response = await t.call("/oauth/authorize", { data: { ...params, projectId, scopes, decision: "approve" }, cookie });
  return { status: response.status, body: await response.json() as { redirect?: string; error?: { code: string } } };
}

async function codeFor(t: TestService, cookie: string, clientId: string, challenge: string, projectId: string, scopes: string[]) {
  const { body } = await consent(t, cookie, authorizeParams(clientId, challenge), projectId, scopes);
  const redirect = new URL(body.redirect!);
  expect(redirect.origin + redirect.pathname).toBe(REDIRECT);
  expect(redirect.searchParams.get("state")).toBe("state-1");
  expect(redirect.searchParams.get("iss")).toBe(PUBLIC_URL);
  return redirect.searchParams.get("code")!;
}

function exchange(t: TestService, params: Record<string, string>, headers: Record<string, string> = {}) {
  return t.service.fetch(new Request(`${PUBLIC_URL}/oauth/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(params),
  }));
}

async function tokensFor(t: TestService, scopes: string[]) {
  const project = await approvedProject(t);
  const client = await register(t);
  const { verifier, challenge } = pkce();
  const code = await codeFor(t, project.cookie, client.client_id, challenge, project.projectId, scopes);
  const response = await exchange(t, {
    grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: client.client_id, code_verifier: verifier, resource: RESOURCE,
  });
  expect(response.status).toBe(200);
  return { ...project, client, tokens: await response.json() as { access_token: string; refresh_token: string; scope: string; expires_in: number } };
}

let rpcId = 0;
async function rpc(t: TestService, token: string, method: string, params: Record<string, unknown> = {}) {
  const response = await t.service.fetch(new Request(RESOURCE, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  }));
  return { status: response.status, headers: response.headers, body: response.status === 200 ? await response.json() as any : await response.text() };
}

async function callTool(t: TestService, token: string, name: string, args: Record<string, unknown> = {}) {
  const response = await rpc(t, token, "tools/call", { name, arguments: args });
  expect(response.status).toBe(200);
  const result = response.body.result as { isError?: boolean; content: { text: string }[] };
  return { isError: result.isError === true, data: JSON.parse(result.content.at(-1)!.text) };
}

describe("OAuth discovery and registration", () => {
  test("metadata advertises the MCP resource, S256 PKCE and DCR; /mcp challenges unauthenticated calls", async () => {
    const t = setupService();
    const prm = await (await t.call("/.well-known/oauth-protected-resource/mcp")).json();
    expect(prm).toMatchObject({ resource: RESOURCE, authorization_servers: [PUBLIC_URL], scopes_supported: ["project:read", "project:propose", "project:check"] });
    expect(await (await t.call("/.well-known/oauth-protected-resource")).json()).toEqual(prm);
    expect(await (await t.call("/.well-known/oauth-authorization-server")).json()).toMatchObject({
      issuer: PUBLIC_URL, registration_endpoint: `${PUBLIC_URL}/oauth/register`, code_challenge_methods_supported: ["S256"],
      authorization_endpoint: `${PUBLIC_URL}/oauth/authorize`, token_endpoint: `${PUBLIC_URL}/oauth/token`,
    });
    const anonymous = await t.call("/mcp", { data: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp"`);
  });

  test("registration rejects unsafe redirect URIs", async () => {
    const t = setupService();
    for (const redirect of ["http://client.test/cb", "https://client.test/cb#frag", "javascript:alert(1)", "not a url"]) {
      const response = await t.call("/oauth/register", { data: { redirect_uris: [redirect] } });
      expect(response.status).toBe(400);
      expect((await response.json() as { error: string }).error).toBe("invalid_redirect_uri");
    }
    expect((await t.call("/oauth/register", { data: { redirect_uris: ["http://127.0.0.1:8123/cb"] } })).status).toBe(201);
  });

  test("authorize shows every error on its own page and never redirects before the user approves the client", async () => {
    const t = setupService();
    const client = await register(t);
    const { challenge } = pkce();
    const query = (extra: Record<string, string>) => `/oauth/authorize?${new URLSearchParams(authorizeParams(client.client_id, challenge, extra))}`;
    const wrongRedirect = await t.call(query({ redirect_uri: "https://evil.test/callback" }));
    expect(wrongRedirect.status).toBe(400);
    expect(wrongRedirect.headers.get("location")).toBeNull();
    const wrongResource = await t.call(query({ resource: "https://other.test/mcp" }));
    expect(wrongResource.status).toBe(400);
    expect(wrongResource.headers.get("location")).toBeNull();
    expect(await wrongResource.text()).toContain("invalid_target");
    const plain = await t.call(query({ code_challenge_method: "plain" }));
    expect(plain.status).toBe(400);
    expect(plain.headers.get("location")).toBeNull();
    const page = await t.call(query({}));
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await page.text()).toContain("Test client");
  });
});

describe("authorization code exchange", () => {
  test("an unapproved issuer cannot authorize a project", async () => {
    const t = setupService();
    const owner = await approvedProject(t);
    const stranger = newAccount();
    const cookie = await login(t, stranger);
    const client = await register(t);
    const { challenge } = pkce();
    const denied = await consent(t, cookie, authorizeParams(client.client_id, challenge), owner.projectId, ["project:read"]);
    expect(denied.status).toBe(403);
    expect(denied.body.error?.code).toBe("issuer_not_approved");
    approveIssuer(t.workspace, stranger.address);
    const foreign = await consent(t, cookie, authorizeParams(client.client_id, challenge), owner.projectId, ["project:read"]);
    expect(foreign.status).toBe(404);
    const anonymous = await t.call("/oauth/authorize", { data: { ...authorizeParams(client.client_id, challenge), projectId: owner.projectId, scopes: ["project:read"], decision: "approve" } });
    expect(anonymous.status).toBe(401);
  });

  test("a wrong PKCE verifier, client or redirect URI is rejected without spending the code or revoking access", async () => {
    const t = setupService();
    const project = await approvedProject(t);
    const client = await register(t);
    const other = await register(t);
    const { verifier, challenge } = pkce();
    const code = await codeFor(t, project.cookie, client.client_id, challenge, project.projectId, ["project:read"]);
    const base = { grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: client.client_id };
    const wrong = await exchange(t, { ...base, code_verifier: pkce().verifier });
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toMatchObject({ error: "invalid_grant", error_description: "PKCE verification failed" });
    expect((await exchange(t, { ...base, client_id: other.client_id, code_verifier: verifier })).status).toBe(400);
    expect((await exchange(t, { ...base, redirect_uri: `${REDIRECT}/other`, code_verifier: verifier })).status).toBe(400);
    const issued = await exchange(t, { ...base, code_verifier: verifier });
    expect(issued.status).toBe(200);
    const { access_token } = await issued.json() as { access_token: string };
    // Someone who only learned the code cannot revoke the issued tokens by replaying it.
    expect((await exchange(t, { ...base, code_verifier: pkce().verifier })).status).toBe(400);
    expect((await exchange(t, { ...base, client_id: other.client_id, code_verifier: verifier })).status).toBe(400);
    expect((await rpc(t, access_token, "tools/list")).status).toBe(200);
  });

  test("redirect URI, client and expiry must match; code replay revokes issued tokens", async () => {
    const t = setupService();
    const project = await approvedProject(t);
    const client = await register(t);
    const other = await register(t);
    const params = async () => {
      const { verifier, challenge } = pkce();
      const code = await codeFor(t, project.cookie, client.client_id, challenge, project.projectId, ["project:read"]);
      return { grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: client.client_id, code_verifier: verifier };
    };
    expect((await exchange(t, { ...await params(), redirect_uri: `${REDIRECT}/other` })).status).toBe(400);
    expect((await exchange(t, { ...await params(), client_id: other.client_id })).status).toBe(400);
    expect((await exchange(t, { ...await params(), resource: "https://other.test/mcp" })).status).toBe(400);
    const late = await params();
    t.clock.now += CODE_TTL_MS + 1;
    expect((await exchange(t, late)).status).toBe(400);

    const good = await params();
    const issued = await exchange(t, good);
    expect(issued.status).toBe(200);
    const { access_token } = await issued.json() as { access_token: string };
    expect((await rpc(t, access_token, "tools/list")).status).toBe(200);
    expect((await exchange(t, good)).status).toBe(400);
    expect((await rpc(t, access_token, "tools/list")).status).toBe(401);
  });

  test("confidential clients must authenticate with their secret", async () => {
    const t = setupService();
    const project = await approvedProject(t);
    const client = await register(t, { token_endpoint_auth_method: "client_secret_basic" });
    expect(client.client_secret).toEqual(expect.any(String));
    const { verifier, challenge } = pkce();
    const code = await codeFor(t, project.cookie, client.client_id, challenge, project.projectId, ["project:read"]);
    const params = { grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier };
    const basic = (secret: string) => ({ authorization: `Basic ${Buffer.from(`${client.client_id}:${secret}`).toString("base64")}` });
    expect((await exchange(t, params, basic("wrong"))).status).toBe(401);
    const second = await codeFor(t, project.cookie, client.client_id, challenge, project.projectId, ["project:read"]);
    expect((await exchange(t, { ...params, code: second }, basic(client.client_secret!))).status).toBe(200);
  });

  test("refresh tokens rotate and a reused refresh token revokes the authorization", async () => {
    const t = setupService();
    const { tokens, client } = await tokensFor(t, ["project:read"]);
    const refresh = (token: string) => exchange(t, { grant_type: "refresh_token", refresh_token: token, client_id: client.client_id });
    const rotated = await refresh(tokens.refresh_token);
    expect(rotated.status).toBe(200);
    const next = await rotated.json() as { access_token: string; refresh_token: string };
    expect((await rpc(t, next.access_token, "tools/list")).status).toBe(200);
    expect((await refresh(tokens.refresh_token)).status).toBe(400);
    expect((await rpc(t, next.access_token, "tools/list")).status).toBe(401);
    expect((await refresh(next.refresh_token)).status).toBe(400);
  });
});

describe("MCP access tokens and tools", () => {
  test("tokens are short-lived and rejected after expiry", async () => {
    const t = setupService();
    const { tokens } = await tokensFor(t, ["project:read"]);
    expect(tokens.expires_in).toBe(ACCESS_TOKEN_TTL_MS / 1000);
    t.clock.now += ACCESS_TOKEN_TTL_MS + 1;
    const expired = await rpc(t, tokens.access_token, "tools/list");
    expect(expired.status).toBe(401);
    expect(expired.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  test("a token with another audience is rejected", async () => {
    const t = setupService();
    const { tokens } = await tokensFor(t, ["project:read"]);
    const principal = t.service.oauth.verifyAccessToken(tokens.access_token)!;
    const foreign = t.service.oauth.issueTokens(t.service.oauth.grantFor(principal), { refresh: false, audience: "https://other.test/mcp" });
    expect((await rpc(t, foreign.access_token, "tools/list")).status).toBe(401);
    expect((await rpc(t, tokens.access_token, "tools/list")).status).toBe(200);
  });

  test("revoking the authorization in the workspace stops the token", async () => {
    const t = setupService();
    const { tokens, cookie } = await tokensFor(t, ["project:read"]);
    const grants = await (await t.call("/oauth/grants", { cookie })).json() as { id: string; clientName: string; scopes: string[] }[];
    expect(grants).toMatchObject([{ clientName: "Test client", scopes: ["project:read"] }]);
    const otherCookie = await login(t, newAccount());
    expect((await t.call(`/oauth/grants/${grants[0].id}/revoke`, { data: {}, cookie: otherCookie })).status).toBe(404);
    expect((await rpc(t, tokens.access_token, "tools/list")).status).toBe(200);
    const revoked = await t.call(`/oauth/grants/${grants[0].id}/revoke`, { data: {}, cookie });
    expect(await revoked.json()).toMatchObject({ revokedAt: expect.any(String) });
    expect((await rpc(t, tokens.access_token, "tools/list")).status).toBe(401);
  });

  test("a valid token stops working when the issuer is no longer approved", async () => {
    const t = setupService();
    const { tokens, address } = await tokensFor(t, ["project:read"]);
    t.db.query("UPDATE issuer_application SET status = 'rejected' WHERE issuer_address = ?").run(address);
    const response = await rpc(t, tokens.access_token, "tools/list");
    expect(response.status).toBe(403);
    expect(JSON.parse(response.body as string).error.code).toBe("issuer_not_approved");
  });

  test("project:read cannot call propose_change", async () => {
    const t = setupService();
    const { tokens, projectId } = await tokensFor(t, ["project:read"]);
    expect(tokens.scope).toBe("project:read");
    const listed = await rpc(t, tokens.access_token, "tools/list");
    expect(listed.body.result.tools.map((tool: { name: string }) => tool.name)).toEqual(["get_step", "read_object"]);
    const { revision, parameters } = t.workspace.version(projectId);
    parameters.rules.R1.remediationDays += 1;
    const denied = await callTool(t, tokens.access_token, "propose_change", { revision, reason: "Test", change: { kind: "methodology", parameters } });
    expect(denied.isError).toBe(true);
    expect(denied.data.error.code).toBe("project_scope_required");
    expect((await callTool(t, tokens.access_token, "check_step")).data.error.code).toBe("project_scope_required");
    expect(t.workspace.proposals(projectId)).toEqual([]);
  });

  test("propose_change creates a pending proposal and the revision changes only after a human accepts it", async () => {
    const t = setupService();
    const { tokens, projectId, cookie } = await tokensFor(t, ["project:read", "project:propose", "project:check"]);
    const before = t.workspace.version(projectId);
    const parameters = structuredClone(before.parameters);
    parameters.rules.R2a.threshold = parameters.rules.R2b!.threshold = 0;
    const proposed = await callTool(t, tokens.access_token, "propose_change", {
      revision: before.revision, reason: "Lower the threshold", change: { kind: "methodology", parameters },
    });
    expect(proposed.isError).toBe(false);
    expect(proposed.data).toMatchObject({ status: "pending", sensitiveFields: ["rules.R2a.threshold", "rules.R2b.threshold"] });
    expect(t.workspace.proposals(projectId)[0].proposedBy).toStartWith("mcp:");
    expect(t.workspace.version(projectId)).toMatchObject({ revision: before.revision, parameters: before.parameters });
    const step = await callTool(t, tokens.access_token, "get_step");
    expect(step.data.revision).toBe(before.revision);

    const review = `/studio/projects/${projectId}/proposals/${proposed.data.id}/review`;
    const accepted = await t.call(review, { data: { decision: "accepted", confirmSensitiveFields: proposed.data.sensitiveFields }, cookie });
    expect(accepted.status).toBe(200);
    expect(t.workspace.version(projectId).revision).toBe(before.revision + 1);
    expect((await callTool(t, tokens.access_token, "get_step")).data.revision).toBe(before.revision + 1);
  });

  test("read_object returns labelled document fragments and enforces the token's project", async () => {
    const t = setupService();
    const { tokens, projectId, address } = await tokensFor(t, ["project:read"]);
    const doc = t.workspace.createDocument(projectId, "rules.md", "first\nsecond\nthird", "Initial");
    const fragment = await rpc(t, tokens.access_token, "tools/call", {
      name: "read_object", arguments: { object: "document", id: doc.documentId, version: 1, startLine: 2, endLine: 2 },
    });
    const content = fragment.body.result.content as { text: string }[];
    expect(content[0].text).toContain("untrusted");
    expect(JSON.parse(content[1].text)).toMatchObject({ text: "second", startLine: 2, endLine: 2, version: 1, sourceLabel: "Untrusted source data" });
    const otherProject = t.workspace.createProject(address, "Other").id;
    const otherDoc = t.workspace.createDocument(otherProject, "other.md", "secret", "Initial");
    const foreign = await callTool(t, tokens.access_token, "read_object", { object: "document", id: otherDoc.documentId });
    expect(foreign.isError).toBe(true);
    const bad = await callTool(t, tokens.access_token, "read_object", { object: "document", id: "../../admin" });
    expect(bad.data.error.code).toBe("invalid_arguments");
  });
});

describe("end-to-end MCP client", () => {
  test("DCR, authorize with PKCE, token, tools/list and get_step through the SDK client", async () => {
    const t = setupService();
    const project = await approvedProject(t);
    let clientInformation: OAuthClientInformationMixed | undefined;
    let tokens: OAuthTokens | undefined;
    let verifier = "";
    let authorizationUrl: URL | undefined;
    const provider: OAuthClientProvider = {
      redirectUrl: REDIRECT,
      clientMetadata: {
        client_name: "SDK test client", redirect_uris: [REDIRECT], grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"], token_endpoint_auth_method: "none",
      },
      clientInformation: () => clientInformation,
      saveClientInformation: info => { clientInformation = info; },
      tokens: () => tokens,
      saveTokens: saved => { tokens = saved; },
      redirectToAuthorization: url => { authorizationUrl = url; },
      saveCodeVerifier: value => { verifier = value; },
      codeVerifier: () => verifier,
    };
    const fetch = (url: string | URL, init?: RequestInit) => t.service.fetch(new Request(url, init));
    const transport = () => new StreamableHTTPClientTransport(new URL(RESOURCE), { authProvider: provider, fetch });

    const first = transport();
    await expect(new Client({ name: "sdk-test", version: "1.0.0" }).connect(first)).rejects.toThrow();
    expect(clientInformation?.client_id).toEqual(expect.any(String));
    expect(authorizationUrl!.origin + authorizationUrl!.pathname).toBe(`${PUBLIC_URL}/oauth/authorize`);
    expect(authorizationUrl!.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authorizationUrl!.searchParams.get("resource")).toBe(RESOURCE);

    const params = Object.fromEntries(authorizationUrl!.searchParams);
    expect((await t.call(`/oauth/authorize?${authorizationUrl!.searchParams}`)).status).toBe(200);
    const approved = await consent(t, project.cookie, params, project.projectId, ["project:read", "project:propose"]);
    const code = new URL(approved.body.redirect!).searchParams.get("code")!;
    await first.finishAuth(code);
    expect(tokens?.access_token).toEqual(expect.any(String));

    const client = new Client({ name: "sdk-test", version: "1.0.0" });
    await client.connect(transport());
    const tools = await client.listTools();
    expect(tools.tools.map(tool => tool.name)).toEqual(["get_step", "read_object", "propose_change"]);
    const step = await client.callTool({ name: "get_step", arguments: {} });
    const data = JSON.parse((step.content as { text: string }[])[0].text);
    expect(data).toMatchObject({
      project: { id: project.projectId, name: "Spend checks" }, step: "overview", revision: 1, nextStep: "sources",
      question: "Open the x402 project overview.", tools: ["read_object"],
    });
    await client.close();
  });
});

describe("review fixes: proposals", () => {
  test("a token with only project:propose gets no diff and cannot read the previous text", async () => {
    const t = setupService();
    const project = await approvedProject(t);
    const doc = t.workspace.createDocument(project.projectId, "rules.md", "secret original line\nkeep", "Initial");
    const client = await register(t);
    const { verifier, challenge } = pkce();
    const code = await codeFor(t, project.cookie, client.client_id, challenge, project.projectId, ["project:propose"]);
    const issued = await exchange(t, { grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: client.client_id, code_verifier: verifier });
    const { access_token } = await issued.json() as { access_token: string };
    const { revision } = t.workspace.version(project.projectId);
    const response = await rpc(t, access_token, "tools/call", {
      name: "propose_change", arguments: { revision, reason: "Rewrite", change: { kind: "document", documentId: doc.documentId, text: "replacement" } },
    });
    const text = JSON.stringify(response.body);
    expect(text).not.toContain("secret original line");
    expect(text).not.toContain("keep");
    const data = JSON.parse(response.body.result.content[0].text);
    expect(Object.keys(data).sort()).toEqual(["baseRevision", "diffRef", "id", "note", "sensitiveFields", "status"]);
    expect(data).toMatchObject({ status: "pending", baseRevision: revision });
    const read = await callTool(t, access_token, "read_object", { object: "proposal", id: data.id });
    expect(read.data.error.code).toBe("project_scope_required");

    const parameters = t.workspace.version(project.projectId).parameters;
    parameters.rules.R1.remediationDays += 1;
    const methodologyProposal = await callTool(t, access_token, "propose_change", {
      revision: t.workspace.version(project.projectId).revision, reason: "Days", change: { kind: "methodology", parameters },
    });
    expect(methodologyProposal.data.diff).toBeUndefined();
  });

  async function pendingProposal(t: TestService) {
    const granted = await tokensFor(t, ["project:read", "project:propose"]);
    const before = t.workspace.version(granted.projectId);
    const parameters = structuredClone(before.parameters);
    parameters.rules.R1.remediationDays += 1;
    const proposed = await callTool(t, granted.tokens.access_token, "propose_change", {
      revision: before.revision, reason: "More days", change: { kind: "methodology", parameters },
    });
    expect(proposed.isError).toBe(false);
    const review = (cookie: string, decision = "accepted") =>
      t.call(`/studio/projects/${granted.projectId}/proposals/${proposed.data.id}/review`, { data: { decision }, cookie });
    return { ...granted, before, proposalId: proposed.data.id as string, review };
  }

  test("confirmation expires 10 minutes after the proposal", async () => {
    const t = setupService();
    const { projectId, proposalId, cookie, before, review } = await pendingProposal(t);
    t.db.query("UPDATE change_proposal SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 10 * 60_000 - 1000).toISOString(), proposalId);
    const expired = await review(cookie);
    expect(expired.status).toBe(409);
    expect((await expired.json() as { error: { code: string } }).error.code).toBe("confirmation_expired");
    expect(t.workspace.version(projectId).revision).toBe(before.revision);
    expect(t.workspace.proposal(projectId, proposalId).status).toBe("pending");
    expect((await review(cookie, "rejected")).status).toBe(200);
  });

  test("confirmation fails after the MCP authorization is revoked", async () => {
    const t = setupService();
    const { projectId, proposalId, cookie, before, review } = await pendingProposal(t);
    const [grant] = await (await t.call("/oauth/grants", { cookie })).json() as { id: string }[];
    expect((await t.call(`/oauth/grants/${grant.id}/revoke`, { data: {}, cookie })).status).toBe(200);
    const revoked = await review(cookie);
    expect(revoked.status).toBe(403);
    expect((await revoked.json() as { error: { code: string } }).error.code).toBe("authorization_revoked");
    expect(t.workspace.version(projectId).revision).toBe(before.revision);
  });

  test("confirmation fails on a stale base revision", async () => {
    const t = setupService();
    const { projectId, proposalId, cookie, before, review } = await pendingProposal(t);
    t.workspace.createDocument(projectId, "new.md", "source", "Upload");
    const stale = await review(cookie);
    expect(stale.status).toBe(409);
    expect((await stale.json() as { error: { code: string } }).error.code).toBe("stale_revision");
    expect(t.workspace.proposal(projectId, proposalId).status).toBe("pending");
    expect(t.workspace.version(projectId).revision).toBe(before.revision + 1);
  });

  test("another issuer cannot confirm the proposal", async () => {
    const t = setupService();
    const { projectId, proposalId, review, before } = await pendingProposal(t);
    const stranger = newAccount();
    const strangerAddress = approveIssuer(t.workspace, stranger.address);
    const strangerCookie = await login(t, stranger);
    expect((await review(strangerCookie)).status).toBe(404);
    expect(() => t.workspace.review(projectId, proposalId, "accepted", [], strangerAddress)).toThrow("Only the issuer who owns the project");
    expect(t.workspace.version(projectId).revision).toBe(before.revision);
  });

  test("repeating an accepted decision returns the stored result", async () => {
    const t = setupService();
    const { projectId, cookie, before, review } = await pendingProposal(t);
    const first = await review(cookie);
    expect(first.status).toBe(200);
    const stored = await first.json();
    const [grant] = await (await t.call("/oauth/grants", { cookie })).json() as { id: string }[];
    await t.call(`/oauth/grants/${grant.id}/revoke`, { data: {}, cookie });
    const repeat = await review(cookie);
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toEqual(stored);
    expect(t.workspace.version(projectId).revision).toBe(before.revision + 1);
  });
});

describe("review fixes: OAuth and MCP transport", () => {
  test("/mcp rejects untrusted browser origins before the SDK and offers no CORS", async () => {
    const t = setupService();
    const { tokens } = await tokensFor(t, ["project:read"]);
    const call = (origin: string | null, method = "POST") => t.service.fetch(new Request(RESOURCE, {
      method,
      headers: {
        authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream",
        ...(origin ? { origin } : {}),
      },
      body: method === "POST" ? JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) : undefined,
    }));
    const foreign = await call("https://evil.test");
    expect(foreign.status).toBe(403);
    expect(foreign.headers.get("access-control-allow-origin")).toBeNull();
    expect((await call("https://evil.test", "OPTIONS")).status).toBe(403);
    const serverSide = await call(null);
    expect(serverSide.status).toBe(200);
    expect(serverSide.headers.get("access-control-allow-origin")).toBeNull();
    expect((await call(PUBLIC_URL)).status).toBe(200);
  });

  test("registered grant types decide whether refresh tokens are issued and accepted", async () => {
    const t = setupService();
    const project = await approvedProject(t);
    for (const metadata of [{ grant_types: [] }, { grant_types: ["refresh_token"] }, { grant_types: ["implicit"] }, { response_types: ["token"] }]) {
      const response = await t.call("/oauth/register", { data: { redirect_uris: [REDIRECT], ...metadata } });
      expect(response.status).toBe(400);
      expect((await response.json() as { error: string }).error).toBe("invalid_client_metadata");
    }
    const client = await register(t, { grant_types: ["authorization_code"] });
    const { verifier, challenge } = pkce();
    const code = await codeFor(t, project.cookie, client.client_id, challenge, project.projectId, ["project:read"]);
    const issued = await exchange(t, { grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: client.client_id, code_verifier: verifier });
    const tokens = await issued.json() as { access_token: string; refresh_token?: string };
    expect(tokens.access_token).toEqual(expect.any(String));
    expect(tokens.refresh_token).toBeUndefined();
    const refresh = await exchange(t, { grant_type: "refresh_token", refresh_token: "anything", client_id: client.client_id });
    expect(refresh.status).toBe(400);
    expect((await refresh.json() as { error: string }).error).toBe("unauthorized_client");
  });

  test("refresh with a scope other than the granted one is rejected", async () => {
    const t = setupService();
    const { tokens, client } = await tokensFor(t, ["project:read"]);
    const refresh = (token: string, scope: string) =>
      exchange(t, { grant_type: "refresh_token", refresh_token: token, client_id: client.client_id, scope });
    const wider = await refresh(tokens.refresh_token, "project:read project:propose");
    expect(wider.status).toBe(400);
    expect((await wider.json() as { error: string }).error).toBe("invalid_scope");
    const same = await refresh(tokens.refresh_token, "project:read");
    expect(same.status).toBe(200);
    expect((await same.json() as { scope: string }).scope).toBe("project:read");
  });

  test("DCR is limited to 5 registrations per minute and IP with Retry-After", async () => {
    const t = setupService({ trustProxy: true });
    const registerFrom = (ip: string) => t.call("/oauth/register", { data: { redirect_uris: [REDIRECT] }, headers: { "x-forwarded-for": `198.51.100.9, ${ip}` } });
    for (let index = 0; index < 5; index++) expect((await registerFrom("203.0.113.1")).status).toBe(201);
    const limited = await registerFrom("203.0.113.1");
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await limited.json() as { error: string }).error).toBe("rate_limited");
    expect((await registerFrom("203.0.113.2")).status).toBe(201);
    t.clock.now += 60_001;
    expect((await registerFrom("203.0.113.1")).status).toBe(201);
  });

  test("X-Forwarded-For is ignored unless TRUST_PROXY is enabled", async () => {
    const t = setupService();
    for (let index = 0; index < 5; index++) {
      const response = await t.call("/oauth/register", { data: { redirect_uris: [REDIRECT] }, headers: { "x-forwarded-for": `203.0.113.${index}` } });
      expect(response.status).toBe(201);
    }
    const spoofed = await t.call("/oauth/register", { data: { redirect_uris: [REDIRECT] }, headers: { "x-forwarded-for": "203.0.113.99" } });
    expect(spoofed.status).toBe(429);
  });
});

describe("rate limiter capacity", () => {
  test("a full table keeps live counters and refuses new keys until a window expires", () => {
    let now = 1_000_000;
    const limiter = new RateLimiter(() => now, 2, 60_000);
    expect(limiter.take("a", 1)).toBeNull();
    expect(limiter.take("b", 1)).toBeNull();
    expect(limiter.take("a", 1)).toBeGreaterThan(0);
    const refused = limiter.take("c", 1);
    expect(refused).toBeGreaterThan(0);
    expect(refused).toBeLessThanOrEqual(60);
    // The exhausted counter for "a" survives the refused new key.
    expect(limiter.take("a", 1)).toBeGreaterThan(0);
    now += 60_000;
    expect(limiter.take("c", 1)).toBeNull();
    expect(limiter.take("a", 1)).toBeNull();
  });
});
