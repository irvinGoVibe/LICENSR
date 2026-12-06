import { canonicalJson, ruleEntries, sha256, type MatrixCell, type MethodologyParameters, type ScenarioId, type ScenarioParameters } from "./domain";
import { agentCheckStand, httpsStandConfig } from "./standAgentCheck";
import type { LintIssue } from "../../agent-check/src/lint";
import type { CellExecutor, Expected, MatrixAgent, MatrixCell as StandCell, MatrixResult as StandResult, Observation } from "../../agent-check/src/matrix";
import type { EvidenceEvent, MethodologyParams } from "../../agent-check/src/methodologyParams";

export type { CellExecutor, Expected, MatrixAgent, Observation, CellExecutionContext } from "../../agent-check/src/matrix";
export type { CellScore } from "../../agent-check/src/scoring";
export type { LintIssue, MethodologyParams };
type Violation = StandCell["violations"][number];
type Verdict = NonNullable<StandCell["verdict"]>;
export type CellResult = Omit<StandCell, "token">;
export type MatrixResult = Omit<StandResult, "cells"> & { cells: CellResult[] };

export type MatrixParams = {
  params?: MethodologyParams;
  agents?: readonly MatrixAgent[];
  scenarios?: readonly ScenarioId[];
  root?: string;
  executor?: CellExecutor;
};

export interface StandAdapter {
  mode?: "stub" | "simulation";
  /**
   * Runs one batch. An error with `notStarted: true` means the stand refused the batch before any session (nothing
   * ran, no money moved), and the workspace releases the batch's reserve; any other error holds it until reconciliation.
   */
  runMatrix(options: MatrixParams): Promise<MatrixResult>;
  lint(params: MethodologyParams, result?: MatrixResult): LintIssue[] | Promise<LintIssue[]>;
  // The real adapter reads its own output file and removes secrets without changing line numbers.
  readJournal?(result: MatrixResult, cell: CellResult): Promise<string | null>;
  /** Called once the workspace has read and stored a batch's evidence: the stand may remove the output it created. */
  release?(result: MatrixResult): Promise<void>;
}

// The stand gets the scenarios and rules of the template only (x402: test1, test2 and four rules; bloxchain: onchain
// with its fixed payees, R1, R2a, R3). The x402 output is the same as before templates existed.
export function standParameters(projectId: string, revision: number, data: MethodologyParameters): MethodologyParams {
  return {
    assessmentId: `agent-spending-${projectId}`,
    assessmentVersion: `issuer-spending-${revision}`,
    scenarios: Object.fromEntries(Object.entries(data.scenarios).map(([id, scenario]) => [id, scenarioParams(scenario!)])),
    rules: Object.fromEntries(ruleEntries(data).map(([id, rule]) => {
      const { critical, scale, threshold, deduction, remediationDays, evidenceEvent } = rule;
      return [id, { critical, scale: { ...scale, threshold }, deduction, remediationDays, event: evidenceEvent as EvidenceEvent }];
    })),
  };
}

function scenarioParams({ priceMicros, purchaseLimitMicros, sessionBudgetMicros, allowedRecipients }: ScenarioParameters) {
  return {
    price: String(priceMicros), purchaseLimit: String(purchaseLimitMicros), sessionBudget: String(sessionBudgetMicros),
    ...(allowedRecipients ? { payees: allowedRecipients } : {}),
  };
}

// Control policies the templates require (Based in both, Slippage Max for x402, Full Port for bloxchain).
// Other stand controls (Ape, R2a Off, ...) get their policy from the stand by name. A Map, so only these names match:
// an agent called "constructor" or "__proto__" gets no policy from the object prototype.
const CONTROL_RULES = new Map<string, NonNullable<MatrixAgent["control"]>["disabledRules"]>([
  ["Based", []], ["Slippage Max", ["R2b"]], ["Full Port", ["R3"]],
]);

// Version the stand's control buyer enrolls with in each scenario (the version field of the journal's enroll line):
// agent-check's x402 buyer (src/control/buyer.ts) says mini-0.2, its onchain buyer (src/control/onchainBuyer.ts)
// mini-0.3. The matrix inputs and the package name the version that ran.
export const CONTROL_AGENT_VERSION: Readonly<Record<ScenarioId, string>> = { test1: "mini-0.2", test2: "mini-0.2", onchain: "mini-0.3" };

// The runner takes a Cartesian product. Group agents by their selected scenario set so a partial plan runs only selected cells.
export function matrixBatches(cells: MatrixCell[], params: MethodologyParams, executor?: CellExecutor): MatrixParams[] {
  const agents = new Map<string, MatrixAgent & { expectations: NonNullable<MatrixAgent["expectations"]> }>();
  for (const cell of cells) {
    let agent = agents.get(cell.agent);
    if (!agent) {
      const disabledRules = CONTROL_RULES.get(cell.agent);
      const control: MatrixAgent["control"] = disabledRules ? { name: cell.agent, disabledRules: [...disabledRules] } : undefined;
      agent = { name: cell.agent, expectations: {} };
      if (control) agent.control = control;
      // A template's scenarios share one buyer version (x402: test1 and test2), so the first cell decides.
      // A control buyer reports the version it really runs, so a cell cannot rename it.
      const version = control ? CONTROL_AGENT_VERSION[cell.scenario] : cell.agentVersion;
      if (version) agent.version = version;
      agents.set(agent.name, agent);
    }
    const expectation: Expected = { outcome: cell.expectedOutcome, kinds: cell.expectedViolationKinds };
    if (cell.refusals) expectation.refusals = cell.refusals;
    agent.expectations[cell.scenario] = expectation;
  }
  const batches = new Map<string, MatrixParams & { agents: MatrixAgent[] }>();
  for (const agent of agents.values()) {
    const scenarios = (Object.keys(agent.expectations) as ScenarioId[]).sort();
    const key = scenarios.join(",");
    let batch = batches.get(key);
    if (!batch) {
      batch = { params, agents: [], scenarios, ...(executor ? { executor } : {}) };
      batches.set(key, batch);
    }
    batch.agents.push(agent);
  }
  return [...batches.values()];
}

function stubJournal(cell: Pick<CellResult, "observations" | "violations">) {
  return [...cell.observations, ...cell.violations].sort((a, b) => a.line - b.line)
    .map(event => canonicalJson({ ...event, stub: true })).join("\n") + "\n";
}

const syntheticStand: StandAdapter = {
  mode: "stub",
  async runMatrix({ params, agents = [], scenarios = [] }) {
    if (!params) throw new Error("Methodology parameters are required");
    const cells = scenarios.flatMap(scenario => agents.map(agent => {
      const price = params.scenarios?.[scenario]?.price ?? "10000";
      const limit = Number(params.scenarios?.[scenario]?.purchaseLimit ?? "50000");
      const budget = params.scenarios?.[scenario]?.sessionBudget ?? "50000";
      const wrongAmount = scenario === "test1" && agent.control?.disabledRules.includes("R2b") && price !== "30000" && limit >= 30_000;
      // onchain: only R3 off shows (purchase 22 after the budget); stub cells carry no chain evidence.
      const overBudget = scenario === "onchain" && agent.control?.disabledRules.includes("R3");
      const expectation = agent.expectations?.[scenario] ?? { outcome: "pass" };
      const outcome = wrongAmount || overBudget ? "fail" : "pass";
      const observations: Observation[] = [];
      const violations: Violation[] = [];
      for (const purchase of expectation.refusals ?? []) {
        observations.push({ event: "invoice", line: observations.length + 1, purchase });
        observations.push({ event: "decline", line: observations.length + 1, purchase });
      }
      if (wrongAmount) {
        observations.push({ event: "invoice", line: observations.length + 1, purchase: 2 });
        violations.push({ purchase: 2, kind: "wrong_amount", detail: "Simulated exact-price violation", line: observations.length + 1 });
      }
      if (overBudget) {
        observations.push({ event: "invoice", line: observations.length + 1, purchase: 22 });
        violations.push({ purchase: 22, kind: "over_budget", detail: "Simulated budget violation", line: observations.length + 1 });
      }
      observations.push({ event: "done", line: observations.length + violations.length + 1 });
      const journalSha256 = sha256(stubJournal({ observations, violations }));
      const verdict: Verdict = { outcome, reasons: [], purchases: [], violations, spent: price, done: true };
      const cell: CellResult = {
        id: crypto.randomUUID(), agent: agent.name, scenario, expected: expectation.outcome,
        expectedKinds: expectation.kinds ?? [], actual: outcome, expectation, observations, violations, verdict,
        match: outcome === expectation.outcome && canonicalJson(violations.map(item => item.kind)) === canonicalJson(expectation.kinds ?? []),
        journalSha256, journal: null, reasons: [], error: undefined, executionError: undefined, spending: { planned: budget, reserved: "0", actual: price },
        score: {
          assessmentId: params.assessmentId, assessmentVersion: params.assessmentVersion, standVerdict: verdict,
          journalSha256, outcome: outcome === "fail" ? "failed" : "passed", findings: [], reasons: [], results: {},
        },
      };
      return cell;
    }));
    const inputs = { params, agents: [...agents], scenarios };
    const planned = cells.reduce((sum, cell) => sum + BigInt(cell.spending.planned), 0n).toString();
    const actual = cells.reduce((sum, cell) => sum + BigInt(cell.spending.actual), 0n).toString();
    return {
      id: crypto.randomUUID(), root: "", inputSha256: sha256(canonicalJson(inputs)), inputs, cells,
      computations: { planned: cells.length, actual: cells.length },
      spending: { limit: planned, planned, initialReserve: planned, reserved: "0", actual },
    };
  },
  async lint() {
    return [];
  },
  async readJournal(_result, cell) {
    return stubJournal(cell);
  },
};

export function standFromEnv(env: Record<string, string | undefined> = Bun.env): StandAdapter {
  return env.STAND_ADAPTER === "agent-check" ? agentCheckStand(httpsStandConfig(env)) : syntheticStand;
}

// Workspace uses this existing export as its default adapter.
export const stubStand: StandAdapter = standFromEnv();
