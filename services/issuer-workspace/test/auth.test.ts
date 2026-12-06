import { describe, expect, test } from "bun:test";
import { NONCE_TTL_MS, SESSION_TTL_MS } from "../src/wallet";
import { approveIssuer, challenge, login, newAccount, profile, setupService } from "./helpers";

async function errorCode(response: Response) {
  return ((await response.json()) as { error: { code: string } }).error.code;
}

describe("wallet sign-in", () => {
  test("a valid signature creates an httpOnly Lax session for the signer", async () => {
    const t = setupService();
    const account = newAccount();
    const issued = await challenge(t, account.address);
    expect(issued.message).toContain("licensr.test wants you to sign in with your Ethereum account:");
    expect(issued.message).toContain(`\n${account.address}\n`);
    expect(issued.message).toContain("\nChain ID: 8453\n");
    expect(issued.message).toContain(`\nNonce: ${issued.nonce}\n`);
    expect(issued.message).toContain("URI: https://licensr.test");
    const signature = await account.signMessage({ message: issued.message });
    const response = await t.call("/auth/verify", { data: { message: issued.message, signature } });
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toStartWith("__Host-licensr_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain(`Max-Age=${SESSION_TTL_MS / 1000}`);
    const session = await t.call("/auth/session", { cookie: cookie.split(";")[0] });
    expect(await session.json()).toMatchObject({ address: account.address.toLowerCase(), admin: false });
    const issuer = await t.call("/issuer", { cookie: cookie.split(";")[0] });
    expect(await issuer.json()).toMatchObject({ address: account.address.toLowerCase(), chainId: 8453, status: "draft" });
  });

  test("a signature from another key is rejected and does not consume the nonce", async () => {
    const t = setupService();
    const account = newAccount();
    const { message } = await challenge(t, account.address);
    const forged = await newAccount().signMessage({ message });
    const rejected = await t.call("/auth/verify", { data: { message, signature: forged } });
    expect(rejected.status).toBe(401);
    expect(await errorCode(rejected)).toBe("login_signature_invalid");
    expect(rejected.headers.get("set-cookie")).toBeNull();
    const signature = await account.signMessage({ message });
    expect((await t.call("/auth/verify", { data: { message, signature } })).status).toBe(200);
  });

  test("a replayed nonce is rejected", async () => {
    const t = setupService();
    const account = newAccount();
    const { message } = await challenge(t, account.address);
    const signature = await account.signMessage({ message });
    expect((await t.call("/auth/verify", { data: { message, signature } })).status).toBe(200);
    const replay = await t.call("/auth/verify", { data: { message, signature } });
    expect(replay.status).toBe(401);
    expect(await errorCode(replay)).toBe("login_nonce_used");
  });

  test("an expired nonce is rejected", async () => {
    const t = setupService();
    const account = newAccount();
    const { message } = await challenge(t, account.address);
    const signature = await account.signMessage({ message });
    t.clock.now += NONCE_TTL_MS + 1;
    const expired = await t.call("/auth/verify", { data: { message, signature } });
    expect(expired.status).toBe(401);
    expect(await errorCode(expired)).toBe("login_nonce_expired");
  });

  test("a message edited for another chain or domain does not create a session", async () => {
    const t = setupService();
    const account = newAccount();
    const { message } = await challenge(t, account.address);
    for (const edited of [message.replace("Chain ID: 8453", "Chain ID: 1"), message.replace("licensr.test wants", "evil.test wants")]) {
      const signature = await account.signMessage({ message: edited });
      const response = await t.call("/auth/verify", { data: { message: edited, signature } });
      expect(response.status).toBe(401);
      expect(await errorCode(response)).toBe("login_message_unknown");
    }
  });

  test("sessions expire, sign out revokes them, and forged cookies are ignored", async () => {
    const t = setupService();
    const cookie = await login(t, newAccount());
    expect((await t.call("/issuer", { cookie })).status).toBe(200);
    expect((await t.call("/issuer", { cookie: "__Host-licensr_session=forged" })).status).toBe(401);
    expect((await t.call("/auth/logout", { data: {}, cookie })).status).toBe(200);
    expect((await t.call("/issuer", { cookie })).status).toBe(401);
    const second = await login(t, newAccount());
    t.clock.now += SESSION_TTL_MS + 1;
    expect((await t.call("/issuer", { cookie: second })).status).toBe(401);
  });

  test("cross-origin writes with a session cookie are rejected", async () => {
    const t = setupService();
    const cookie = await login(t, newAccount());
    const response = await t.call("/issuer", { method: "PUT", data: profile, cookie, headers: { origin: "https://evil.test" } });
    expect(response.status).toBe(403);
    expect((await t.call("/issuer", { method: "PUT", data: profile, cookie, headers: { origin: "https://licensr.test" } })).status).toBe(200);
  });

  test("requests forwarded by a TLS proxy keep their body and pass the core same-origin upload check", async () => {
    const t = setupService();
    const account = newAccount();
    const address = approveIssuer(t.workspace, account.address);
    const projectId = t.workspace.createProject(address, "Proxy").id;
    const cookie = await login(t, account);
    const forwarded = (path: string, init: RequestInit) => t.service.fetch(new Request(`http://127.0.0.1:3001${path}`, init));
    const put = await forwarded("/issuer", {
      method: "PUT", headers: { cookie, "content-type": "application/json", origin: "https://licensr.test" },
      body: JSON.stringify({ name: "Behind proxy" }),
    });
    expect(await put.json()).toMatchObject({ profile: { name: "Behind proxy" } });
    const upload = await forwarded(`/studio/projects/${projectId}/documents?name=notes.md&reason=Upload`, {
      method: "POST", headers: { cookie, "content-type": "text/markdown", origin: "https://licensr.test" }, body: "# Notes",
    });
    expect(upload.status).toBe(201);
  });

  test("the development header is ignored unless devAuth is enabled", async () => {
    const t = setupService();
    const response = await t.call("/issuer", { headers: { "x-issuer-address": newAccount().address } });
    expect(response.status).toBe(401);
  });
});

describe("Studio password sign-in", () => {
  test("the wallet binds its existing issuer, recovery rotates credentials and revokes password sessions", async () => {
    const owner = newAccount();
    const t = setupService({ admins: [owner.address] });
    const walletCookie = await login(t, owner);
    const address = owner.address.toLowerCase();
    const project = t.workspace.createProject(address, "Owner workflow");
    const password = crypto.randomUUID();
    const data = { username: "Studio.Owner", password };
    const bind = (cookie: string, password: string) => t.call("/auth/password", { method: "PUT", cookie, data: { ...data, password } });
    expect((await bind("", password)).status).toBe(403);
    expect((await bind(walletCookie, password)).status).toBe(200);
    const outsider = await login(t, newAccount());
    expect((await bind(outsider, crypto.randomUUID())).status).toBe(409);
    const attempt = (username: string, password: string) => t.call("/auth/password", { data: { username, password } });
    for (const [name, pw] of [["unknown.name", password], [data.username, "wrong password"]]) {
      const failure = await attempt(name, pw);
      expect(failure.status).toBe(401);
      expect(await errorCode(failure)).toBe("invalid_credentials");
    }
    const signedIn = await attempt("studio.owner", password);
    expect(signedIn.status).toBe(200);
    expect(await signedIn.json()).toMatchObject({ address, method: "password", admin: false });
    const cookie = signedIn.headers.get("set-cookie")!.split(";")[0];
    expect(await (await t.call("/studio/projects", { cookie })).json()).toMatchObject([{ id: project.id }]);
    expect((await t.call("/admin/applications", { cookie })).status).toBe(401);
    expect((await bind(cookie, crypto.randomUUID())).status).toBe(403);
    const replacement = crypto.randomUUID();
    expect((await bind(walletCookie, replacement)).status).toBe(200);
    expect((await t.call("/auth/session", { cookie })).status).toBe(401);
    expect((await attempt(data.username, password)).status).toBe(401);
    expect((await attempt(data.username, replacement)).status).toBe(200);
    expect((await t.call("/auth/session", { cookie: walletCookie })).status).toBe(200);
  });

  test("password attempts from one client have a bounded rate", async () => {
    const t = setupService();
    for (let i = 0; i < 10; i++)
      expect((await t.call("/auth/password", { data: { username: "tester", password: "wrong" } })).status).toBe(401);
    const blocked = await t.call("/auth/password", { data: { username: "tester", password: "wrong" } });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
});

describe("issuer application and admin review", () => {
  test("a fresh wallet can work on a project before applying, with paid runs and package submission locked", async () => {
    const t = setupService();
    const cookie = await login(t, newAccount());
    expect(await (await t.call("/studio/projects", { cookie })).json()).toEqual([]);
    const created = await t.call("/studio/projects", { data: { name: "First methodology" }, cookie });
    expect(created.status).toBe(201);
    const { id } = await created.json() as { id: string };
    const path = `/studio/projects/${id}`;
    expect((await t.call(path, { cookie })).status).toBe(200);
    expect(await (await t.call("/issuer", { cookie })).json()).toMatchObject({ status: "draft", application: null });
    expect((await t.call("/issuer", { method: "PUT", data: profile, cookie })).status).toBe(200);
    const submitted = await t.call("/issuer/submit", { data: {}, cookie });
    expect(await submitted.json()).toMatchObject({ status: "submitted", id: expect.any(String), submittedAt: expect.any(String) });
    expect(await (await t.call("/studio/projects", { cookie })).json()).toMatchObject([{ id, name: "First methodology" }]);
    const run = await t.call(`${path}/runs`, { data: { revision: 1 }, cookie, headers: { "Idempotency-Key": "test" } });
    expect(run.status).toBe(403);
    expect(await errorCode(run)).toBe("issuer_not_approved");
    const submit = await t.call(`${path}/packages/submit`, { data: { digest: "a".repeat(64) }, cookie });
    expect(submit.status).toBe(403);
    expect(await errorCode(submit)).toBe("issuer_not_approved");
  });

  test("a non-admin cannot list or decide applications; an admin wallet can", async () => {
    const admin = newAccount();
    const t = setupService({ admins: [admin.address] });
    const issuerCookie = await login(t, newAccount());
    await t.call("/issuer", { method: "PUT", data: profile, cookie: issuerCookie });
    const application = await (await t.call("/issuer/submit", { data: {}, cookie: issuerCookie })).json() as { id: string };
    const approve = `/admin/applications/${application.id}/approve`;
    expect((await t.call("/admin/applications", { cookie: issuerCookie })).status).toBe(401);
    expect((await t.call(approve, { data: { comment: "Self approval" }, cookie: issuerCookie })).status).toBe(401);
    expect((await t.call(approve, { data: { comment: "No session" } })).status).toBe(401);
    expect((await t.call("/issuer", { cookie: issuerCookie }).then(r => r.json()) as { status: string }).status).toBe("submitted");

    const adminCookie = await login(t, admin);
    expect(await (await t.call("/auth/session", { cookie: adminCookie })).json()).toMatchObject({ admin: true });
    const queue = await (await t.call("/admin/applications?status=submitted", { cookie: adminCookie })).json() as { id: string }[];
    expect(queue.map(item => item.id)).toEqual([application.id]);
    const decided = await t.call(approve, { data: { comment: "Approved" }, cookie: adminCookie });
    expect(await decided.json()).toMatchObject({ status: "approved", decidedBy: `admin:${admin.address.toLowerCase()}` });
    expect((await t.call("/studio/projects", { data: { name: "Spend checks" }, cookie: issuerCookie })).status).toBe(201);
  });

  test("needs_info returns the same application; rejection keeps the reason and a new application gets a new ID", async () => {
    const admin = newAccount();
    const t = setupService({ admins: [admin.address] });
    const issuerCookie = await login(t, newAccount());
    const adminCookie = await login(t, admin);
    await t.call("/issuer", { method: "PUT", data: profile, cookie: issuerCookie });
    const first = await (await t.call("/issuer/submit", { data: {}, cookie: issuerCookie })).json() as { id: string };
    await t.call(`/admin/applications/${first.id}/needs_info`, { data: { comment: "Add links" }, cookie: adminCookie });
    expect(await (await t.call("/issuer", { cookie: issuerCookie })).json()).toMatchObject({ status: "needs_info", application: { adminComment: "Add links" } });
    await t.call("/issuer", { method: "PUT", data: { links: ["https://example.test/work"] }, cookie: issuerCookie });
    const resubmitted = await (await t.call("/issuer/submit", { data: {}, cookie: issuerCookie })).json() as { id: string };
    expect(resubmitted.id).toBe(first.id);
    await t.call(`/admin/applications/${first.id}/reject`, { data: { comment: "Not enough experience" }, cookie: adminCookie });
    expect(await (await t.call("/issuer", { cookie: issuerCookie })).json()).toMatchObject({ status: "rejected", application: { adminComment: "Not enough experience" } });
    const second = await (await t.call("/issuer/submit", { data: {}, cookie: issuerCookie })).json() as { id: string };
    expect(second.id).not.toBe(first.id);
    await t.call(`/admin/applications/${second.id}/approve`, { data: { comment: "Approved" }, cookie: adminCookie });
    expect((await t.call("/studio/projects", { cookie: issuerCookie })).status).toBe(200);
  });

  test("approval helper opens projects for the issuer address", async () => {
    const t = setupService();
    const account = newAccount();
    approveIssuer(t.workspace, account.address);
    const cookie = await login(t, account);
    expect((await t.call("/studio/projects", { cookie })).status).toBe(200);
  });
});

describe("review fixes: sign-in", () => {
  test("nonce issuance is limited to 20 per minute and IP", async () => {
    const t = setupService();
    const address = newAccount().address;
    for (let index = 0; index < 20; index++) expect((await t.call("/auth/nonce", { data: { address } })).status).toBe(200);
    const limited = await t.call("/auth/nonce", { data: { address } });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toEqual(expect.any(String));
    expect(await errorCode(limited)).toBe("rate_limited");
  });

  test("the nonce is consumed with the time taken after signature verification", async () => {
    const t = setupService();
    const account = newAccount();
    const { message, expiresAt } = await challenge(t, account.address);
    const signature = await account.signMessage({ message });
    const expiry = Date.parse(expiresAt);
    let reads = 0;
    // First read (before the signature check) is inside the window, the next one is past it.
    Object.defineProperty(t.clock, "now", { get: () => (reads++ === 0 ? expiry - 1 : expiry + 1) });
    const response = await t.call("/auth/verify", { data: { message, signature } });
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("the sign-in script checks for Base before signing and validates next by origin", async () => {
    const t = setupService();
    const page = await (await t.call("/login")).text();
    expect(page).toContain('"eth_chainId"');
    expect(page).toContain('"0x2105"');
    expect(page).toContain("wallet_switchEthereumChain");
    expect(page).toContain("new URL(next, location.origin)");
    expect(page).toContain("target.origin === location.origin");
    expect(page).toContain('location.assign("/studio")');
  });
});
