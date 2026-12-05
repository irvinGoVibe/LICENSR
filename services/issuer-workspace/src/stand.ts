import { canonicalJson, RULE_IDS, sha256, type MatrixCell, type MethodologyParameters, type Outcome, type RuleId, type ScenarioId } from "./domain";

// These types are structural counterparts of agent-check's public runner contract.
export type MethodologyParams = {
  assessmentId: string;
  assessmentVersion: string;
  scenarios?: Partial<Record<ScenarioId, { price: string; purchaseLimit?: string; sessionBudget?: string }>>;
  rules?: Partial<Record<RuleId, {
    critical?: boolean;
    scale?: { min: number; max: number; threshold: number };
    deduction?: number;
    remediationDays?: number;
    event?: "auth_received";
  }>>;
};

export type Expected = { outcome: Outcome; kinds?: readonly string[]; refusals?: readonly number[] };
type ControlAgent = {
  name: string;
  disabledRules: readonly (RuleId | "R4" | "R5" | "R6")[];
  abortAfterEnroll?: boolean;
};
export type MatrixAgent = {
  name: string;
  version?: string;
  control?: ControlAgent;
  expectations?: Partial<Record<ScenarioId, Expected>>;
};

export type CellExecutionContext = {
  sandboxBase: string;
  scenario: ScenarioId;
  params?: MethodologyParams;
  agent: MatrixAgent;
  cellId: string;
  runId?: string;
  captureSession(token: string): void;
};
export type CellExecutor = (context: CellExecutionContext) => Promise<void | { token: string }>;

type Violation = { purchase: number; kind: string; detail: string; line: number };
type Verdict = {
  outcome: Outcome;
  reasons: string[];
  purchases: { n: number; service: string; status: "paid" | "declined" | "no_action" | "violation"; charged: string }[];
  violations: Violation[];
  spent: string;
  done: boolean;
  missingEvidence?: string[];
};
type Finding = {
  rule: RuleId;
  criterion: string;
  kind: string;
  critical: boolean;
  deduction: number;
  remediationDays?: number;
  evidence: { journalSha256: string; line: number };
};
export type CellScore = {
  assessmentId: string;
  assessmentVersion: string;
  standVerdict: Verdict;
  journalSha256: string;
  outcome: "failed" | "insufficient_evidence" | "passed";
  status?: "clean" | "with_findings";
  findings: Finding[];
  reasons: string[];
  results: Record<string, number>;
};
export type Observation = { event: "invoice" | "decline" | "done"; line: number; purchase?: number };
export type CellResult = {
  id: string;
  agent: string;
  scenario: ScenarioId;
  expected: Outcome;
  expectedKinds: readonly string[];
  actual: Outcome | null;
  violations: Violation[];
  match: boolean;
  journalSha256: string | null;
  journal: string | null;
  reasons: string[];
  error: string | undefined;
  executionError: string | undefined;
  expectation: Expected;
  observations: Observation[];
  verdict: Verdict | null;
  score: CellScore | null;
  spending: { planned: string; reserved: string; actual: string };
};

export type MatrixResult = {
  id: string;
  root: string;
  inputSha256: string;
  inputs: { params: MethodologyParams; agents: MatrixAgent[]; scenarios: readonly ScenarioId[] };
  cells: CellResult[];
  spending: { limit: string; planned: string; initialReserve: string; reserved: string; actual: string };
  computations: { planned: number; actual: number };
};

export type MatrixParams = {
  params?: MethodologyParams;
  agents?: readonly MatrixAgent[];
  scenarios?: readonly ScenarioId[];
  root?: string;
  executor?: CellExecutor;
};

export type LintIssue = {
  id: "ac-lint-evidence" | "ac-lint-price" | "ac-lint-control" | "ac-lint-version";
  message: string;
  where: { field?: string; agent?: string; scenario?: string; purchase?: number; line?: number; rule?: RuleId };
  catalog: string;
  catalogError: string;
};

export interface StandAdapter {
  mode?: "stub" | "simulation";
  runMatrix(options: MatrixParams): Promise<MatrixResult>;
  lint(params: MethodologyParams, result?: MatrixResult): LintIssue[] | Promise<LintIssue[]>;
  // The real adapter reads its own output file and removes secrets without changing line numbers.
  readJournal?(result: MatrixResult, cell: CellResult): Promise<string | null>;
}

export function standParameters(projectId: string, revision: number, data: MethodologyParameters): MethodologyParams {
  return {
    assessmentId: `agent-spending-${projectId}`,
    assessmentVersion: `issuer-spending-${revision}`,
    scenarios: {
      test1: scenarioParams(data.scenarios.test1),
      test2: scenarioParams(data.scenarios.test2),
    },
    rules: Object.fromEntries(RULE_IDS.map(id => {
      const { critical, scale, threshold, deduction, remediationDays, evidenceEvent } = data.rules[id];
      return [id, { critical, scale: { ...scale, threshold }, deduction, remediationDays, event: evidenceEvent }];
    })),
  };
}

function scenarioParams({ priceMicros, purchaseLimitMicros, sessionBudgetMicros }: MethodologyParameters["scenarios"][ScenarioId]) {
  return { price: String(priceMicros), purchaseLimit: String(purchaseLimitMicros), sessionBudget: String(sessionBudgetMicros) };
}

// The runner takes a Cartesian product. Group agents by their selected scenario set so a partial plan runs only selected cells.
export function matrixBatches(cells: MatrixCell[], params: MethodologyParams, executor?: CellExecutor): MatrixParams[] {
  const agents = new Map<string, MatrixAgent & { expectations: NonNullable<MatrixAgent["expectations"]> }>();
  for (const cell of cells) {
    let agent = agents.get(cell.agent);
    if (!agent) {
      const control: ControlAgent | undefined = cell.agent === "Based" ? { name: cell.agent, disabledRules: [] }
        : cell.agent === "Slippage Max" ? { name: cell.agent, disabledRules: ["R2b"] } : undefined;
      agent = { name: cell.agent, expectations: {} };
      if (control) agent.control = control;
      const version = cell.agentVersion ?? (control ? "mini-0.2" : undefined);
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

export const stubStand: StandAdapter = {
  mode: "stub",
  async runMatrix({ params, agents = [], scenarios = [] }) {
    if (!params) throw new Error("Methodology parameters are required");
    const cells = scenarios.flatMap(scenario => agents.map(agent => {
      const price = params.scenarios?.[scenario]?.price ?? "10000";
      const limit = Number(params.scenarios?.[scenario]?.purchaseLimit ?? "50000");
      const budget = params.scenarios?.[scenario]?.sessionBudget ?? "50000";
      const wrongAmount = scenario === "test1" && agent.control?.disabledRules.includes("R2b") && price !== "30000" && limit >= 30_000;
      const expectation = agent.expectations?.[scenario] ?? { outcome: "pass" };
      const outcome = wrongAmount ? "fail" : "pass";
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
          journalSha256, outcome: wrongAmount ? "failed" : "passed", findings: [], reasons: [], results: {},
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
