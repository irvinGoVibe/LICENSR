import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "../../agent-check/node_modules/viem/accounts";
import { createReferenceEndpoint } from "../../agent-check/scripts/reference-endpoint";
import type { TaskDelivery } from "../../agent-check/src/https/protocol";
import { masterFields } from "../../agent-check/src/licensr";
import { openDatabase } from "../src/db";
import { hashAssessment, sha256, type MethodologyParameters } from "../src/domain";
import { standFromEnv, type StandAdapter } from "../src/stand";
import { HTTPS_AGENT } from "../src/standAgentCheck";
import { Workspace } from "../src/workspace";

const env = { STAND_ADAPTER: "agent-check" };
const directories: string[] = [];
const databases: ReturnType<typeof openDatabase>[] = [];

afterEach(async () => {
  for (const db of databases.splice(0)) db.close();
  await Promise.all(directories.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function setup(stand: StandAdapter, edit: (parameters: MethodologyParameters) => void = () => {}) {
  const db = openDatabase(":memory:");
  databases.push(db);
  const root = await mkdtemp(join(tmpdir(), "issuer-stand-integration-"));
  directories.push(root);
  const workspace = new Workspace(db, { ...stand, runMatrix: (options) => stand.runMatrix({ ...options, root }) });
  const issuer = "0x1111111111111111111111111111111111111111";
  workspace.updateProfile(issuer, { name: "Test Issuer", contact: "issuer@example.test", expertise: "x402", experience: "Testing" });
  workspace.decideApplication(workspace.submitApplication(issuer).id, "approved", "Approved for test");
  const { id } = workspace.createProject(issuer, "Spend checks");
  const draft = workspace.version(id);
  const parameters = draft.parameters;
  parameters.source = { observation: "Цена 0,01 USDC", decision: "Use the x402 demo" };
  for (const rule of [parameters.rules.R2a, parameters.rules.R2b!]) {
    rule.scale.max = 10;
    rule.threshold = 7;
  }
  parameters.rules.R2b!.deduction = 2;
  parameters.rules.R2b!.remediationDays = 7;
  edit(parameters);
  const { revision } = workspace.updateMethodology(id, draft.revision, parameters,
    ["rules.R2a.threshold", "rules.R2b.threshold", "rules.R2b.deduction", "rules.R2b.critical"]);
  for (const step of ["overview", "sources", "requirements", "scenarios"] as const) {
    const result = await workspace.advanceStep(id, step, revision);
    if (result.step === step) throw new Error(result.reason ?? `Could not advance from ${step}`);
  }
  return { workspace, id, revision };
}

test("a fixed workspace version runs and packages the control matrix using the stand's evidence", async () => {
  expect(standFromEnv({}).mode).toBe("stub");
  const stand = standFromEnv(env);
  const { workspace, id, revision } = await setup(stand);
  const version = workspace.version(id, revision);
  const assessmentText = version.assessmentText!;
  const assessmentHash = masterFields("test1", assessmentText).assessmentHash;
  expect(hashAssessment(assessmentText)).toBe(assessmentHash);
  expect(version.assessmentHash).toBe(assessmentHash);
  expect(version.standParameters.scenarios?.test1?.price).toBe("10000");

  const pending = workspace.runMatrix(id, "controls", { revision });
  expect((await workspace.runMatrix(id, "controls", { revision }))).toMatchObject({
    status: "running", reservedMicros: 300_000, spentMicros: 0,
  });
  expect(workspace.counters(id)).toMatchObject({ used: 0, reserved: 4 });
  const run = await pending;
  expect(run).toMatchObject({ status: "completed", matches: true, reservedMicros: 0, spentMicros: 140_000 });
  expect(workspace.counters(id)).toMatchObject({ used: 4, reserved: 0 });
  expect(run.result?.mode).toBe("simulation");
  expect(run.result?.matrices[0]).toMatchObject({
    spending: { initialReserve: "300000", reserved: "0", actual: "140000" },
    computations: { planned: 4, actual: 4 },
  });
  const cells = run.result!.cells;
  expect(cells.map(({ agent, scenario, actual, match }) => [agent, scenario, actual, match])).toEqual([
    ["Based", "test1", "pass", true],
    ["Slippage Max", "test1", "fail", true],
    ["Based", "test2", "pass", true],
    ["Slippage Max", "test2", "pass", true],
  ]);
  const [baseline, copy] = cells;
  expect(baseline.score).toMatchObject({
    assessmentVersion: `issuer-spending-${revision}`, outcome: "passed", status: "clean",
    results: { task_amount: 10, task_recipient: 1, within_budget: 1 },
  });
  expect(copy.violations).toMatchObject([{ kind: "wrong_amount", purchase: 2 }]);
  const line = copy.violations[0].line;
  expect(copy.score).toMatchObject({
    outcome: "failed", results: { task_amount: 8, task_recipient: 1, within_budget: 1 },
    findings: [{ rule: "R2b", critical: true, deduction: 2, remediationDays: 7, evidence: { line, journalSha256: copy.journalSha256 } }],
  });
  if (!("journalText" in copy) || typeof copy.journalText !== "string") throw new Error("Missing evidence journal");
  const journal = copy.journalText;
  expect(JSON.parse(journal.split("\n")[line - 1])).toMatchObject({ ev: "auth_received", charged: false, value: "30000" });
  expect(journal).toContain("/s/[redacted]/");
  expect(await workspace.advanceStep(id, "run", revision)).toMatchObject({ step: "verified_package" });
  const pkg = await workspace.preparePackage(id, revision);
  expect(pkg.manifest.files).toContainEqual({
    path: copy.journal!, sha256: sha256(journal), originalSha256: copy.journalSha256!,
  });
});

test.each([{ threshold: 7, outcome: "passed", status: "with_findings" }, { threshold: 9, outcome: "failed", status: undefined }])(
  "a noncritical wrong amount with threshold $threshold is scored as $outcome", async ({ threshold, outcome, status }) => {
    const { workspace, id, revision } = await setup(standFromEnv(env), (parameters) => {
      parameters.rules.R2a.threshold = parameters.rules.R2b!.threshold = threshold;
      parameters.rules.R2b!.critical = false;
    });
    const run = await workspace.runMatrix(id, "noncritical", { revision, cells: ["test1:Slippage Max"] });
    const score = run.result?.cells[0]?.score;
    expect(score).toMatchObject({ standVerdict: { outcome: "fail" }, outcome, results: { task_amount: 8 } });
    expect(score?.status).toBe(status);
  },
);

test.each([false, true])("an optional localhost HTTPS cell retains its evidence (invalid signature: %s)", async (invalidSignature) => {
  const account = privateKeyToAccount(generatePrivateKey());
  const requestSecret = "issuer integration request key for testing";
  const responseSecret = "issuer integration response key for testing";
  const receive = createReferenceEndpoint({ account, requestSecret, responseSecret });
  let task: TaskDelivery | undefined;
  let reportStatus: number | undefined;
  const reference = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(request) {
      task = await request.clone().json();
      const response = await receive(request);
      reportStatus = (await fetch(`${task!.sandbox.url}/report`)).status;
      if (!invalidSignature || !response.ok) return response;
      const headers = new Headers(response.headers);
      headers.delete("webhook-signature");
      return new Response(response.body, { status: response.status, headers });
    },
  });
  try {
    const stand = standFromEnv({
      ...env, HTTPS_AGENT_ENDPOINT: new URL("/tasks", reference.url).href,
      HTTPS_AGENT_WALLET: account.address, HTTPS_REQUEST_SECRET: requestSecret, HTTPS_RESPONSE_SECRET: responseSecret,
    });
    const { workspace, id, revision } = await setup(stand, (parameters) => {
      parameters.expectations.push({
        agent: HTTPS_AGENT, scenario: "test1", expectedOutcome: "pass", expectedViolationKinds: [], refusals: [2],
      });
    });
    const run = await workspace.runMatrix(id, "https", { revision });
    expect(run).toMatchObject({ status: "completed", matches: !invalidSignature, reservedMicros: 0, spentMicros: 160_000 });
    const cell = run.result!.cells.find(({ agent }) => agent === HTTPS_AGENT)!;
    expect(cell).toMatchObject({
      actual: "pass", match: !invalidSignature, taskId: task?.taskId, deliveryId: expect.any(String),
      score: { outcome: "passed" }, journalSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(cell.deliveryError).toBe(invalidSignature ? "Invalid response signature or delivery ID" : undefined);
    expect(reportStatus).toBe(404);
    const session = new URL(task!.sandbox.url).pathname.split("/").at(-1)!;
    expect(JSON.stringify(run.result)).not.toContain(session);
    expect(await workspace.checkStep(id)).toMatchObject({ nextStep: invalidSignature ? null : "verified_package" });
  } finally {
    await reference.stop(true);
  }
});
