import { expect, test } from "bun:test";
import { openDatabase } from "../src/db";
import { createApp } from "../src/server";
import { WorkflowControls } from "../src/workflowControls";
import { Workspace } from "../src/workspace";

const issuer = "0x1111111111111111111111111111111111111111";
const otherIssuer = "0x2222222222222222222222222222222222222222";

test("Studio runs the real control matrix and saves a private downloadable report for each workflow", async () => {
  const db = openDatabase(":memory:");
  try {
    const workspace = new Workspace(db);
    workspace.updateProfile(issuer, { name: "QA Issuer", contact: "issuer@example.test", expertise: "x402", experience: "QA", links: [] });
    const application = workspace.submitApplication(issuer);
    workspace.decideApplication(application.id, "approved", "Approved for tests");
    const app = createApp(workspace, { resolveIssuer(req) {
      const address = req.headers.get("x-test-issuer");
      return address ? { kind: "human", address } : null;
    } });
    const request = (template: string, address: string | null = issuer, method = "GET", download = false) => app(new Request(
      `http://studio.test/studio/projects/workflows/${template}/control-run${download ? "?download=1" : ""}`,
      { method, headers: address ? { "x-test-issuer": address } : {} },
    ));

    expect((await request("x402", null)).status).toBe(401);
    expect((await request("x402", otherIssuer, "POST")).status).toBe(403);
    expect(await (await request("x402")).json()).toBeNull();
    const status = await app(new Request("http://studio.test/studio/projects/workflows/x402/control-run?status=1",
      { headers: { "x-test-issuer": issuer } }));
    expect(await status.json()).toEqual({ report: null, canRun: true });
    expect((await request("x402", issuer, "GET", true)).status).toBe(404);

    const [first, retry] = await Promise.all([request("x402", issuer, "POST"), request("x402", issuer, "POST")]);
    expect(first.status).toBe(200);
    const x402 = await first.json();
    expect(await retry.json()).toEqual(x402);
    expect(x402.mode).toBe("x402_sandbox");
    expect(x402.results).toHaveLength(4);
    expect(x402.results).toContainEqual(expect.objectContaining({
      agent: "Slippage Max", scenario: "test1", actual: "fail", match: true,
      violations: [expect.objectContaining({ kind: "wrong_amount" })],
    }));
    expect(x402.results.every((cell: { journalSha256: string; match: boolean }) => /^[a-f0-9]{64}$/.test(cell.journalSha256) && cell.match)).toBe(true);

    const spendGuard = await (await request("bloxchain", issuer, "POST")).json();
    expect(spendGuard.mode).toBe("spendguard_simulator");
    expect(spendGuard.results).toHaveLength(2);
    expect(spendGuard.results).toContainEqual(expect.objectContaining({
      agent: "Full Port", actual: "fail", match: true,
      violations: [expect.objectContaining({ kind: "over_budget" })],
    }));

    expect(await (await request("x402", otherIssuer)).json()).toBeNull();
    const download = await request("x402", issuer, "GET", true);
    expect(download.headers.get("Content-Disposition")).toContain(`x402-control-report-${x402.id}.json`);
    expect(await download.json()).toEqual(x402);
  } finally {
    db.close();
  }
}, 30_000);

test("a named demo wallet can run controls without an approved issuer application", async () => {
  const db = openDatabase(":memory:");
  try {
    const workspace = new Workspace(db);
    workspace.updateProfile(otherIssuer, { name: "Demo account" });
    const controls = new WorkflowControls(workspace, otherIssuer);
    expect(controls.canRun(issuer)).toBe(false);
    expect(controls.canRun(otherIssuer)).toBe(true);
    const report = await controls.run(otherIssuer, "bloxchain");
    expect(report.results).toHaveLength(2);
    expect(controls.latest(otherIssuer, "bloxchain")?.id).toBe(report.id);
    expect(controls.latest(issuer, "bloxchain")).toBeNull();
    expect(workspace.issuer(otherIssuer).status).toBe("draft");
  } finally {
    db.close();
  }
}, 30_000);
