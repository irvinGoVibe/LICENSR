import { afterEach, describe, expect, test } from "bun:test";
import { canonicalJson, hashAssessment, lineDiff, MAX_DOCUMENT_BYTES, packageDigest, sha256, type PackageManifest } from "../src/domain";
import { openDatabase } from "../src/db";
import { OAuthServer } from "../src/oauth";
import { createApp } from "../src/server";
import { stubStand, type StandAdapter } from "../src/stand";
import { Workspace, type WorkspaceOptions } from "../src/workspace";

const issuer = "0x1111111111111111111111111111111111111111";
const otherIssuer = "0x2222222222222222222222222222222222222222";
const testProfile = { name: "Test Issuer", contact: "issuer@example.test", expertise: "x402", experience: "Assessment", links: [] };
const databases: ReturnType<typeof openDatabase>[] = [];

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

function setup(stand = stubStand, options: WorkspaceOptions = { allowStubPackages: true }) {
  const db = openDatabase(":memory:");
  databases.push(db);
  const workspace = new Workspace(db, stand, options);
  return { db, workspace };
}

function approve(workspace: Workspace, address = issuer) {
  workspace.updateProfile(address, testProfile);
  const application = workspace.submitApplication(address);
  workspace.decideApplication(application.id, "approved", "Approved for test");
}

function createProject(workspace: Workspace) {
  approve(workspace);
  return workspace.createProject(issuer, "Spend checks").id;
}

const base = (id: string) => `/studio/projects/${id}`;

/** GET /counters: the issuer's quota across its projects, and this project's share under its default bound of 20. */
const issuerCounts = (used: number, reserved: number, project: { used: number; reserved: number } = { used, reserved }) =>
  ({ scope: "issuer" as const, quota: 20, used, reserved, remaining: Math.max(0, 20 - used - reserved), project: { quota: 20, ...project } });

/** Creates the OAuth tables and a live MCP authorization for the project, as the OAuth server would. */
function mcpGrant(workspace: Workspace, projectId: string, address = issuer) {
  new OAuthServer(workspace, { publicUrl: "https://workspace.test" });
  const grantId = crypto.randomUUID();
  workspace.db.query(`INSERT OR IGNORE INTO oauth_client (client_id, auth_method, name, redirect_uris, created_at)
    VALUES ('test-client', 'none', 'Test client', '[]', 0)`).run();
  workspace.db.query(`INSERT INTO oauth_grant (id, client_id, issuer_address, project_id, scopes, resource, created_at)
    VALUES (?, 'test-client', ?, ?, '["project:propose"]', 'https://workspace.test/mcp', 0)`).run(grantId, address, projectId);
  return grantId;
}

async function readyToRun(workspace: Workspace, id: string, expectations = workspace.version(id).parameters.expectations) {
  const draft = workspace.version(id);
  const parameters = { ...draft.parameters, expectations, source: { observation: "An invoice exceeds the agreed price", decision: "Use the x402 demo" } };
  const { revision } = workspace.updateMethodology(id, draft.revision, parameters, []);
  for (const step of ["overview", "sources", "requirements", "scenarios"] as const) {
    const result = await workspace.advanceStep(id, step, revision);
    expect(result.step).not.toBe(step);
  }
  return revision;
}

function api(workspace: Workspace) {
  const fetch = createApp(workspace, {
    adminToken: "admin-test-token",
    resolveIssuer(req) {
      switch (req.headers.get("authorization")) {
        case "Bearer issuer-test": return { kind: "human", address: issuer };
        case "Bearer other-test": return { kind: "human", address: otherIssuer };
        default: return null;
      }
    },
  });
  return (path: string, method = "GET", data?: unknown, token = "issuer-test", headers?: HeadersInit) => {
    const requestHeaders = new Headers(headers);
    requestHeaders.set("authorization", `Bearer ${token}`);
    if (data !== undefined) requestHeaders.set("content-type", "application/json");
    return fetch(new Request(`http://workspace.test${path}`, {
      method, headers: requestHeaders, body: data === undefined ? undefined : JSON.stringify(data),
    }));
  };
}

describe("workspace workflow", () => {
  test("clarification and approval retain both admin decisions", () => {
    const { workspace } = setup();
    workspace.updateProfile(issuer, testProfile);
    const submitted = workspace.submitApplication(issuer);
    workspace.decideApplication(submitted.id, "needs_info", "Please provide examples", "reviewer-a");
    const resubmitted = workspace.submitApplication(issuer);
    expect(resubmitted).toMatchObject({ id: submitted.id, status: "submitted", adminComment: null });
    const approved = workspace.decideApplication(submitted.id, "approved", "Examples accepted", "reviewer-b");
    expect(approved.decisions).toMatchObject([
      { status: "needs_info", comment: "Please provide examples", decidedBy: "reviewer-a", decidedAt: expect.any(String) },
      { status: "approved", comment: "Examples accepted", decidedBy: "reviewer-b", decidedAt: expect.any(String) },
    ]);
  });

  test("only server gates can advance the project", async () => {
    const { workspace } = setup();
    const id = createProject(workspace);
    const request = api(workspace);
    expect((await request(`${base(id)}/advance_step`, "POST", { step: "run", revision: 1 })).status).toBe(409);
    expect((await request(`${base(id)}/advance_step`, "POST", { step: "overview", revision: 1 })).status).toBe(200);
    const blocked = await request(`${base(id)}/advance_step`, "POST", { step: "sources", revision: 1 });
    expect(await blocked.json()).toMatchObject({ step: "sources", nextStep: null, reason: expect.stringContaining("observable example") });
    const revision = await readyToRunFromSources(workspace, id);
    expect(await workspace.advanceStep(id, "run", revision)).toMatchObject({ step: "run", nextStep: null });
    expect((await request(`${base(id)}/packages/prepare`, "POST", { revision })).status).toBe(409);
  });

  test("edits fork the fixed revision and send the current work back through its gates", async () => {
    const { db, workspace } = setup();
    const id = createProject(workspace);
    const revision = await readyToRun(workspace, id);
    const fixed = workspace.version(id, revision);
    expect(fixed.status).toBe("fixed");
    expect(() => db.run("UPDATE methodology_version SET data = '{}' WHERE project_id = ? AND revision = ?", [id, revision]))
      .toThrow("immutable");
    expect(() => db.run("DELETE FROM methodology_version WHERE project_id = ? AND revision = ?", [id, revision]))
      .toThrow("immutable");
    expect(() => db.run("INSERT OR REPLACE INTO methodology_version (project_id, revision, data) VALUES (?, ?, '{}')", [id, revision]))
      .toThrow("immutable");
    workspace.createDocument(id, "proof.md", "# Source\n", "Add a source");
    expect(workspace.getStep(id)).toMatchObject({ step: "sources", revision: revision + 1 });
    expect(workspace.version(id, revision)).toEqual(fixed);
    expect(workspace.version(id)).toMatchObject({ status: "draft", inputHash: null });
  });

  test("submits the prepared current digest and replays the same receipt after editing", async () => {
    const { workspace } = setup();
    const id = createProject(workspace);
    const revision = await readyToRun(workspace, id);
    const run = await workspace.runMatrix(id, "run-1", { revision });
    expect(run).toMatchObject({ status: "completed", matches: true, spentMicros: 40_000, reservedMicros: 0 });
    expect(await workspace.advanceStep(id, "run", revision)).toMatchObject({ step: "verified_package" });
    const pkg = await workspace.preparePackage(id, revision);
    const originals = Object.fromEntries(run.result!.cells.map(cell => [cell.journal, cell.journalSha256]));
    expect(pkg.manifest.journalHash).toBe(sha256(canonicalJson(originals)));
    expect(pkg.manifest.files.filter(file => file.originalSha256)).toHaveLength(4);
    expect(run.result?.cells[0].score?.assessmentVersion).toBe(`issuer-spending-${revision}`);
    expect((await workspace.preparePackage(id, revision)).digest).toBe(pkg.digest);
    const receipt = workspace.submitPackage(id, pkg.digest);
    expect(workspace.getStep(id)).toMatchObject({ step: "submitted", objectRef: `${base(id)}/packages/${pkg.digest}/receipt` });
    workspace.createDocument(id, "new.txt", "Different inputs", "New source");
    expect(workspace.receipt(id, pkg.digest)).toEqual(receipt);
    expect(workspace.submitPackage(id, pkg.digest)).toEqual(receipt);
  });

  test("blocks stale packages and surfaces stand lint", async () => {
    let lintError = true;
    const { workspace } = setup({ ...stubStand, async lint() {
      return lintError ? [{ id: "ac-lint-evidence", message: "No refusal evidence", where: {}, catalog: "catalog", catalogError: "absence" }] : [];
    } });
    const id = createProject(workspace);
    const revision = await readyToRun(workspace, id);
    await workspace.runMatrix(id, "first", { revision });
    expect(await workspace.checkStep(id)).toMatchObject({ issues: [{ id: "ac-lint-evidence" }], nextStep: null });
    expect(await workspace.advanceStep(id, "run", revision)).toMatchObject({ step: "run", nextStep: null });
    lintError = false;
    await workspace.advanceStep(id, "run", revision);
    lintError = true;
    await expect(workspace.preparePackage(id, revision)).rejects.toThrow("No refusal evidence");
    lintError = false;
    const pkg = await workspace.preparePackage(id, revision);
    workspace.createDocument(id, "edited.md", "new source", "New inputs");
    expect(() => workspace.submitPackage(id, pkg.digest)).toThrow("Current revision");
  });

  test("document versions, rollback and diffs retain the original UTF-8 bytes", async () => {
    const { workspace } = setup();
    const id = createProject(workspace);
    const request = api(workspace);
    const created = await request(`${base(id)}/documents`, "POST", { name: "data.md", text: "\uFEFFcafé\nlast", reason: "Upload" });
    expect(created.status).toBe(201);
    const doc = await created.json() as { documentId: string; bytes: number; sha256: string };
    expect(doc.bytes).toBe(Buffer.byteLength("\uFEFFcafé\nlast"));
    expect(doc.sha256).toBe(sha256("\uFEFFcafé\nlast"));
    const first = workspace.documentVersion(id, doc.documentId, 1);
    workspace.replaceDocument(id, doc.documentId, 1, "edited\nlast", "Correction");
    expect(workspace.documentDiff(id, doc.documentId, 1, 2)).toEqual([
      { kind: "remove", lines: ["\uFEFFcafé"] },
      { kind: "add", lines: ["edited"] },
      { kind: "equal", lines: ["last"] },
    ]);
    workspace.replaceDocument(id, doc.documentId, 2, first.text, "Restore version 1");
    expect(workspace.documentVersions(id, doc.documentId).map(entry => entry.version)).toEqual([3, 2, 1]);
    expect(workspace.documentVersion(id, doc.documentId)).toMatchObject({ text: first.text, sha256: doc.sha256 });
    const fragment = await request(`${base(id)}/documents/${doc.documentId}/versions/1?startLine=2&endLine=2`);
    expect(await fragment.json()).toMatchObject({ startLine: 2, version: 1, text: "last", sourceLabel: "Untrusted source data" });
  });

  test("proposals require a human, the current revision, and explicit confirmation of sensitive fields", async () => {
    const { workspace } = setup();
    const id = createProject(workspace);
    const grantId = mcpGrant(workspace, id);
    const app = createApp(workspace, {
      resolveIssuer: req => req.headers.has("x-mcp")
        ? { kind: "mcp", address: issuer, projectId: id, scopes: ["project:propose"], grantId }
        : { kind: "human", address: issuer },
    });
    const call = (path: string, data: unknown, mcp: boolean) => app(new Request(`http://workspace.test${base(id)}${path}`, {
      method: "POST", body: JSON.stringify(data),
      headers: { "content-type": "application/json", ...(mcp ? { "x-mcp": "yes" } : {}) },
    }));
    const { revision, parameters } = workspace.version(id);
    parameters.rules.R2a.threshold = parameters.rules.R2b!.threshold = 0;
    const proposed = await call("/proposals", { revision, change: { kind: "methodology", parameters }, reason: "Test change" }, true);
    expect(proposed.status).toBe(201);
    const proposal = await proposed.json() as { id: string; sensitiveFields: string[] };
    expect(proposal.sensitiveFields).toEqual(["rules.R2a.threshold", "rules.R2b.threshold"]);
    const review = `/proposals/${proposal.id}/review`;
    expect((await call(review, { decision: "accepted", confirmSensitiveFields: proposal.sensitiveFields }, true)).status).toBe(403);
    expect((await call(review, { decision: "accepted" }, false)).status).toBe(409);
    const confirmed = { decision: "accepted", confirmSensitiveFields: proposal.sensitiveFields };
    expect((await call(review, confirmed, false)).status).toBe(200);
    expect((await call(review, confirmed, false)).status).toBe(200);
    expect(workspace.version(id).revision).toBe(revision + 1);
    expect(workspace.version(id).parameters.rules.R2b!.threshold).toBe(0);
    parameters.rules.R2a.threshold = parameters.rules.R2b!.threshold = 1;
    const pending = workspace.propose(id, revision + 1, { kind: "methodology", parameters }, "Restore", "test");
    workspace.createDocument(id, "new.md", "source", "Upload");
    expect(() => workspace.review(id, pending.id, "accepted", pending.sensitiveFields, issuer)).toThrow("Current revision");
  });

  test("MCP proposals need their authorization: none at creation, unknown at first acceptance", async () => {
    const { workspace } = setup();
    const id = createProject(workspace);
    const withoutGrant = createApp(workspace, {
      resolveIssuer: () => ({ kind: "mcp", address: issuer, projectId: id, scopes: ["project:propose"] }),
    });
    const human = createApp(workspace, { resolveIssuer: () => ({ kind: "human", address: issuer }) });
    const post = (app: typeof human, path: string, data: unknown) => app(new Request(`http://workspace.test${base(id)}${path}`, {
      method: "POST", body: JSON.stringify(data), headers: { "content-type": "application/json" },
    }));
    const { revision, parameters } = workspace.version(id);
    parameters.rules.R1.remediationDays += 1;
    const change = { kind: "methodology" as const, parameters };
    const refused = await post(withoutGrant, "/proposals", { revision, change, reason: "No grant" });
    expect(refused.status).toBe(403);
    expect((await refused.json() as { error: { code: string } }).error.code).toBe("authorization_required");
    expect(() => workspace.propose(id, revision, change, "No grant", `mcp:${issuer}`)).toThrow("requires its OAuth authorization");
    expect(workspace.proposals(id)).toEqual([]);

    // A pending row from before grant binding: grant_id is NULL.
    const legacy = workspace.propose(id, revision, change, "Legacy", `mcp:${issuer}`, mcpGrant(workspace, id));
    workspace.db.query("UPDATE change_proposal SET grant_id = NULL WHERE id = ?").run(legacy.id);
    const rejected = await post(human, `/proposals/${legacy.id}/review`, { decision: "accepted" });
    expect(rejected.status).toBe(403);
    expect((await rejected.json() as { error: { code: string } }).error.code).toBe("authorization_revoked");
    expect(workspace.version(id).revision).toBe(revision);
    expect(workspace.proposal(id, legacy.id).status).toBe("pending");

    // An already accepted decision is still returned as stored.
    const accepted = workspace.propose(id, revision, change, "Bound", `mcp:${issuer}`, mcpGrant(workspace, id));
    const stored = workspace.review(id, accepted.id, "accepted", [], issuer);
    workspace.db.query("UPDATE change_proposal SET grant_id = NULL WHERE id = ?").run(accepted.id);
    const repeat = await post(human, `/proposals/${accepted.id}/review`, { decision: "accepted" });
    expect(repeat.status).toBe(200);
    expect(await repeat.json()).toEqual(stored);
  });
});

async function readyToRunFromSources(workspace: Workspace, id: string) {
  const draft = workspace.version(id);
  const { revision } = workspace.updateMethodology(id, draft.revision, {
    ...draft.parameters, source: { observation: "A payment", decision: "Use the demo" },
  }, []);
  for (const step of ["sources", "requirements", "scenarios"] as const) await workspace.advanceStep(id, step, revision);
  return revision;
}

describe("matrix accounting", () => {
  test("concurrent duplicate key returns the same durable run and reserves once", async () => {
    let calls = 0;
    const barrier = Promise.withResolvers<void>();
    const stand: StandAdapter = { ...stubStand, async runMatrix(params) {
      calls++;
      await barrier.promise;
      return stubStand.runMatrix(params);
    } };
    const { workspace } = setup(stand);
    const id = createProject(workspace);
    const revision = await readyToRun(workspace, id);
    const initial = workspace.runMatrix(id, "same-key", { revision });
    const duplicate = await workspace.runMatrix(id, "same-key", { revision });
    expect(duplicate).toMatchObject({ status: "running", reservedMicros: 300_000 });
    expect(workspace.counters(id)).toEqual(issuerCounts(0, 4));
    await expect(workspace.runMatrix(id, "same-key", { revision, budgetMicros: 400_000 })).rejects.toThrow("different run inputs");
    barrier.resolve();
    expect(await initial).toMatchObject({ id: duplicate.id, status: "completed" });
    expect(await workspace.runMatrix(id, "same-key", { revision })).toMatchObject({ id: duplicate.id });
    expect(calls).toBe(1);
    expect(workspace.counters(id)).toEqual(issuerCounts(4, 0));
  });

  test("an unknown stand outcome holds the reserve until reconciliation and a replay does not execute again", async () => {
    let calls = 0;
    const { workspace } = setup({ ...stubStand, async runMatrix(options) {
      if (++calls === 1) throw new Error("stand unavailable");
      return stubStand.runMatrix(options);
    } });
    const id = createProject(workspace);
    const revision = await readyToRun(workspace, id);
    const run = await workspace.runMatrix(id, "failed", { revision });
    expect(run).toMatchObject({ status: "failed", heldCells: 4, spentMicros: 0 });
    expect(run.reservedMicros).toBeGreaterThan(0);
    expect((await workspace.runMatrix(id, "failed", { revision })).id).toBe(run.id);
    expect(workspace.counters(id)).toEqual(issuerCounts(0, 4));
    await expect(workspace.runMatrix(id, "retry", { revision, retryOf: run.id })).rejects.toMatchObject({ code: "reconcile_required" });
    expect(workspace.reconcileRun(id, run.id)).toMatchObject({ heldCells: 0, reservedMicros: 0, availableMicros: 300_000 });
    expect(workspace.reconcileRun(id, run.id)).toMatchObject({ heldCells: 0 });
    expect(workspace.counters(id)).toEqual(issuerCounts(4, 0));
    expect(await workspace.runMatrix(id, "second", { revision })).toMatchObject({ status: "completed" });
    expect(calls).toBe(2);
  });

  test("a failed batch holds its reserve and preserves completed work", async () => {
    let batches = 0;
    const { workspace } = setup({ ...stubStand, async runMatrix(options) {
      if (++batches === 2) throw new Error("stand unavailable");
      return stubStand.runMatrix(options);
    } });
    const id = createProject(workspace);
    const revision = await readyToRun(workspace, id);
    const run = await workspace.runMatrix(id, "partial", { revision, cells: ["test1:Based", "test2:Slippage Max"] });
    expect(run).toMatchObject({ status: "failed", reservedMicros: 100_000, heldCells: 1, spentMicros: 10_000, availableMicros: 40_000, matches: false });
    expect(run.result?.cells).toHaveLength(1);
    expect(workspace.counters(id)).toEqual(issuerCounts(1, 1));
    expect(workspace.reconcileRun(id, run.id)).toMatchObject({ reservedMicros: 0, availableMicros: 140_000 });
    expect(workspace.counters(id)).toEqual(issuerCounts(2, 0));
  });

  test("passes stand parameters and executor for local and external cells", async () => {
    const executor = async () => {};
    let batches = 0;
    const { workspace } = setup({
      ...stubStand,
      async runMatrix(options) {
        batches++;
        expect(options.executor).toBe(executor);
        expect(options.params?.scenarios?.test1).toEqual({ price: "10000", purchaseLimit: "50000", sessionBudget: "50000" });
        expect(options.params?.rules?.R2b?.scale?.threshold).toBe(1);
        for (const agent of options.agents ?? []) {
          if (agent.name === "External HTTPS") {
            expect(agent.control).toBeUndefined();
            expect(agent.version).toBe("v1");
          } else {
            expect(agent.control?.name).toBe(agent.name);
          }
        }
        return stubStand.runMatrix(options);
      },
    }, { executor });
    const id = createProject(workspace);
    const expected = workspace.version(id).parameters.expectations;
    const revision = await readyToRun(workspace, id, [...expected, {
      scenario: "test1", agent: "External HTTPS", agentVersion: "v1", expectedOutcome: "pass", expectedViolationKinds: [], refusals: [2],
    }]);
    const run = await workspace.runMatrix(id, "mixed", { revision });
    expect(run.matches).toBe(true);
    expect(batches).toBe(2);
    expect(run.result?.cells).toHaveLength(5);
    expect(run.result?.cells.find(cell => cell.agent === "External HTTPS")).toMatchObject({ expectation: { refusals: [2] } });
    expect(await workspace.advanceStep(id, "run", revision)).toMatchObject({ step: "verified_package" });
    await expect(workspace.preparePackage(id, revision)).rejects.toThrow("development mode");
  });

  test("insufficient budget or compute quota cannot move counters below zero", async () => {
    const { workspace, db } = setup();
    const id = createProject(workspace);
    const revision = await readyToRun(workspace, id);
    // The quota is the issuer's: another project of the same issuer has used 19 of the 20 cells.
    const other = workspace.createProject(issuer, "Other").id;
    db.run("UPDATE counters SET cells_used = 19 WHERE project_id = ?", [other]);
    await expect(workspace.runMatrix(id, "small-budget", { revision, budgetMicros: 49_999, cells: ["test1:Based"] }))
      .rejects.toThrow("short by 1");
    await expect(workspace.runMatrix(id, "large-plan", { revision })).rejects.toThrow("short by 3");
    const cell = await workspace.runMatrix(id, "one-cell", { revision, cells: ["test1:Based"] });
    expect(cell).toMatchObject({ availableMicros: 40_000, matches: true, spentMicros: 10_000 });
    expect(workspace.getStep(id).nextStep).toBeNull();
    await expect(workspace.runMatrix(id, "one-more", { revision, cells: ["test1:Based"] })).rejects.toThrow("short by 1");
    expect(workspace.counters(id)).toEqual(issuerCounts(20, 0, { used: 1, reserved: 0 }));
    expect(workspace.counters(other)).toEqual(issuerCounts(20, 0, { used: 19, reserved: 0 }));
  });
});

describe("authorization and digest", () => {
  test("approval never grants access to other wallets' projects or the admin queue", async () => {
    const { workspace } = setup();
    const id = createProject(workspace);
    const request = api(workspace);
    expect((await request("/issuer", "GET", undefined, "other-test")).status).toBe(200);
    const projects = await request("/studio/projects", "GET", undefined, "other-test");
    expect(projects.status).toBe(200);
    expect(await projects.json()).toEqual([]);
    expect((await request(base(id), "GET", undefined, "other-test")).status).toBe(404);
    expect((await request("/admin/applications", "GET", undefined, "other-test")).status).toBe(401);
    expect((await request("/admin/applications", "GET", undefined, "admin-test-token")).status).toBe(200);
    approve(workspace, otherIssuer);
    expect((await request(base(id), "GET", undefined, "other-test")).status).toBe(404);
  });

  test("development header requires DEV_AUTH=1", async () => {
    const prior = Bun.env.DEV_AUTH;
    const { workspace } = setup();
    const app = createApp(workspace);
    const request = () => app(new Request("http://workspace.test/issuer", { headers: { "x-issuer-address": issuer } }));
    try {
      delete Bun.env.DEV_AUTH;
      expect((await request()).status).toBe(401);
      Bun.env.DEV_AUTH = "1";
      expect((await request()).status).toBe(200);
      const withHeader = () => new Request("http://workspace.test/issuer", { headers: { "x-issuer-address": issuer } });
      expect((await createApp(workspace, { resolveIssuer: () => null })(withHeader())).status).toBe(401);
      expect((await createApp(workspace, { resolveIssuer: () => { throw new Error("bad session"); } })(withHeader())).status).toBe(401);
    } finally {
      if (prior === undefined) delete Bun.env.DEV_AUTH;
      else Bun.env.DEV_AUTH = prior;
    }
  });

  test("rejects simple cross-origin mutations and enforces the raw UTF-8 byte limit", async () => {
    const { workspace } = setup();
    const id = createProject(workspace);
    const app = createApp(workspace, { resolveIssuer: () => ({ kind: "human", address: issuer }) });
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
      const request = new Request("https://workspace.test/studio/projects", {
        method: "POST", headers: { "content-type": type }, body: '{"name":"Unwanted project"}',
      });
      expect((await app(request)).status).toBe(415);
    }
    expect(workspace.listProjects(issuer)).toHaveLength(1);
    const submit = new Request("https://workspace.test/issuer/submit", { method: "POST" });
    expect((await app(submit)).status).toBe(415);
    const upload = (text: string, origin: string) => app(new Request(
      `https://workspace.test${base(id)}/documents?name=limit.txt&reason=boundary`, {
        method: "POST", headers: { "content-type": "text/plain; charset=utf-8", origin }, body: text,
      },
    ));
    expect((await upload("cross-site", "https://other.test")).status).toBe(403);
    expect(MAX_DOCUMENT_BYTES).toBe(4_000_000);
    const value = "é".repeat(MAX_DOCUMENT_BYTES / 2);
    const exact = await upload(value, "https://workspace.test");
    expect(exact.status).toBe(201);
    expect(await exact.json()).toMatchObject({ bytes: MAX_DOCUMENT_BYTES });
    expect((await upload(value + "a", "https://workspace.test")).status).toBe(413);
  });

  test("canonical digest ignores key and file order but detects changed bytes", () => {
    const files = [{ path: "b.txt", sha256: sha256("b") }, { path: "a.txt", sha256: sha256("a") }];
    const manifest: PackageManifest = { projectId: "p", schemaVersion: 1, revision: 1, inputHash: "i", runId: "r", journalHash: "j", files };
    expect(canonicalJson({ "3": 1, "10": 2 })).toBe('{"10":2,"3":1}');
    expect(packageDigest(manifest)).toBe(packageDigest({ ...manifest, files: [...files].reverse() }));
    expect(packageDigest(manifest)).not.toBe(packageDigest({ ...manifest, files: [...files.slice(0, 1), { path: "a.txt", sha256: sha256("A") }] }));
  });

  test("assessment placeholder has the bytes32 format and is sensitive to the UTF-8 text", () => {
    expect(hashAssessment("методология\n")).toMatch(/^0x[0-9a-f]{64}$/);
    expect(hashAssessment("методология\n")).not.toBe(hashAssessment("методология"));
  });

  test("diff keeps matching lines between changes", () => {
    expect(lineDiff("a\nb\nc\nd", "a\nx\nc\ny")).toEqual([
      { kind: "equal", lines: ["a"] }, { kind: "remove", lines: ["b"] },
      { kind: "add", lines: ["x"] }, { kind: "equal", lines: ["c"] },
      { kind: "remove", lines: ["d"] }, { kind: "add", lines: ["y"] },
    ]);
  });
});
