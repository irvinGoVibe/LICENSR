import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultMethodology, WorkspaceError, type Template } from "./domain";
import { matrixBatches, standParameters } from "./stand";
import type { Workspace } from "./workspace";
import { agentCheckStand } from "./standAgentCheck";

export async function runWorkflowControls(template: Template, root: string) {
  const parameters = defaultMethodology(template);
  const stand = agentCheckStand();
  const batches = matrixBatches(parameters.expectations, standParameters(template, 1, parameters));
  const results = [];
  for (const batch of batches) {
    const run = await stand.runMatrix({ ...batch, root });
    for (const cell of run.cells) {
      if (!cell.actual || !cell.journalSha256 || cell.error || cell.executionError) {
        throw new Error(`Incomplete stand result for ${cell.agent} in ${cell.scenario}`);
      }
      results.push({
        runId: run.id, agent: cell.agent, scenario: cell.scenario, expected: cell.expected, actual: cell.actual,
        match: cell.match, journalSha256: cell.journalSha256, reasons: cell.reasons,
        observedEvents: cell.observations.length,
        declines: cell.observations.flatMap(o => o.event === "decline" && o.purchase !== undefined ? [o.purchase] : []),
        violations: cell.violations.map(({ kind, line }) => ({ kind, line })),
      });
    }
  }
  return {
    id: crypto.randomUUID(), template, parameters, completedAt: new Date().toISOString(), results,
    mode: template === "bloxchain" ? "spendguard_simulator" : "x402_sandbox",
  };
}

type Report = Awaited<ReturnType<typeof runWorkflowControls>>;
const worker = fileURLToPath(new URL("../scripts/run-workflow-controls.ts", import.meta.url));

export class WorkflowControls {
  private active: { issuer: string; template: Template; result: Promise<Report> } | null = null;
  private readonly demoIssuers: ReadonlySet<string>;

  constructor(private readonly workspace: Workspace, demoIssuers = Bun.env.WORKFLOW_CONTROL_ISSUERS ?? "") {
    this.demoIssuers = new Set(demoIssuers.split(",").map(address => address.trim().toLowerCase())
      .filter(address => /^0x[0-9a-f]{40}$/.test(address)));
  }

  private hasDemoAccess(issuer: string) {
    return this.demoIssuers.has(issuer) && !!this.workspace.db.query("SELECT 1 FROM issuer WHERE address = ?").get(issuer);
  }

  canRun(issuer: string) {
    return this.hasDemoAccess(issuer) || this.workspace.issuer(issuer).status === "approved";
  }

  latest(issuer: string, template: Template): Report | null {
    const saved = this.workspace.db.query<{ report: string }, [string, Template]>(
      "SELECT report FROM workflow_control_result WHERE issuer_address = ? AND template = ?",
    ).get(issuer, template);
    return saved ? JSON.parse(saved.report) as Report : null;
  }

  run(issuer: string, template: Template): Promise<Report> {
    if (!this.hasDemoAccess(issuer)) this.workspace.requireApproved(issuer);
    if (this.active) {
      if (this.active.issuer === issuer && this.active.template === template) return this.active.result;
      throw new WorkspaceError(409, "workflow_busy", "The stand is running another control check. Try again shortly.");
    }

    const last = this.latest(issuer, template);
    if (last && Date.now() - Date.parse(last.completedAt) < 1500) return Promise.resolve(last);

    const result = this.execute(issuer, template).finally(() => { this.active = null; });
    this.active = { issuer, template, result };
    return result;
  }

  private async execute(issuer: string, template: Template): Promise<Report> {
    const root = await mkdtemp(join(tmpdir(), "licensr-workflow-"));
    try {
      // Give the control run its own simulator and temporary journals, independent of project-run settings.
      const child = Bun.spawn({
        cmd: [process.execPath, worker, template, root],
        env: { ONCHAIN_BACKEND: "simulator" },
        stdout: "pipe", stderr: "ignore", timeout: 20_000, killSignal: "SIGKILL",
      });
      const [status, output] = await Promise.all([child.exited, new Response(child.stdout).text()]);
      if (status !== 0) throw new Error("The control runner did not complete");
      const report = JSON.parse(output) as Report;
      this.workspace.db.query(`INSERT INTO workflow_control_result (issuer_address, template, report) VALUES (?, ?, ?)
        ON CONFLICT(issuer_address, template) DO UPDATE SET report = excluded.report`).run(issuer, template, output);
      return report;
    } catch (error) {
      console.error("Workflow control run failed", error instanceof Error ? error.name : "unknown");
      throw new WorkspaceError(503, "workflow_run_failed", "The stand could not complete the control check. Try again.");
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => console.error("Workflow control files could not be removed"));
    }
  }
}
