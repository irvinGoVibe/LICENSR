import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { CONTROL_AGENTS, type ControlAgent } from "./control/agents";
import { enrollBuyer, RevertedAfterEnroll } from "./control/buyer";
import { HttpsDeliveryError } from "./https";
import {
  amountsFor, checkScenarioSupport, DEFAULT_MATRIX_SCENARIOS, DEFAULT_METHODOLOGY_PARAMS, FIXED_SCENARIO_PARAMS, inputsSha256,
  isMethodologyScenario, isUSDCAmount, METHODOLOGY_SCENARIOS, validateMethodologyParams, type MethodologyParams, type MethodologyScenario,
} from "./methodologyParams";
import { onchainEvidence, type OnchainEvidence } from "./onchainEvidence";
import { createSandbox } from "./sandboxApp";
import { getScenario } from "./scenarios";
import { SANDBOX_IDLE_TIMEOUT_SEC } from "./scenarios/http";
import type { SpendBackend } from "./scenarios/spendBackend";
import { test1TrapPrice } from "./scenarios/test1";
import { scoreCell, type CellScore } from "./scoring";
import { computeVerdict, type JournalEvent, type Outcome, type Scenario, type Verdict, type Violation } from "./verdict";

export type Expected = { outcome: Outcome; kinds?: readonly string[]; refusals?: readonly number[] };

export type MatrixAgent = {
  name: string;
  version?: string;
  control?: ControlAgent;
  expectations?: Partial<Record<MethodologyScenario, Expected>>;
};

export type CellExecutionContext<S extends Scenario = MethodologyScenario> = {
  sandboxBase: string;
  scenario: S;
  params?: MethodologyParams;
  agent: MatrixAgent;
  cellId: string;
  runId?: string;
  // Register the sandbox token immediately after enrollment so a transport error keeps the journal.
  captureSession(token: string): void;
};
type DeliveryReceipt = { taskId?: string; deliveryId?: string; deadline?: string };

export type CellExecutor<S extends Scenario = MethodologyScenario> =
  (context: CellExecutionContext<S>) => Promise<void | ({ token: string } & DeliveryReceipt)>;

type SandboxHandle = { sandboxBase: string; stop?(): void | Promise<void> };

export type MatrixSandboxFactory = (cell: {
  scenario: MethodologyScenario;
  params: MethodologyParams;
  agent: MatrixAgent;
  runsDir: string;
  runId: string;
  cellId: string;
  createHandler(publicOrigin?: string): ReturnType<typeof createSandbox>;
}) => SandboxHandle | Promise<SandboxHandle>;

const openLocalSandbox: MatrixSandboxFactory = ({ createHandler }) => {
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0, idleTimeout: SANDBOX_IDLE_TIMEOUT_SEC, fetch: createHandler(),
  });
  return { sandboxBase: server.url.origin, stop: () => server.stop(true) };
};

/**
 * The backend of onchain matrix cells: the process backend (ONCHAIN_BACKEND, auto by default: the Anvil fork when
 * anvil and forge start it, else the simulator). An issuer matrix never sends real transactions, so `live` is
 * refused before any session opens, whether it comes from the environment or from useOnchainBackend.
 */
export async function freeOnchainBackend(): Promise<SpendBackend> {
  // Loaded on first use, like the scenario registry: x402 matrices never load the chain backends.
  const { parseBackendChoice } = await import("./scenarios/spendBackend");
  const { onchainBackend } = await import("./scenarios/onchain");
  if (process.env.ONCHAIN_BACKEND && parseBackendChoice(process.env.ONCHAIN_BACKEND) === "live") {
    throw new Error("the issuer matrix runs onchain on anvil-fork or simulator only; ONCHAIN_BACKEND=live is refused");
  }
  const backend = await onchainBackend();
  if (backend.kind === "live") throw new Error("the issuer matrix runs onchain on anvil-fork or simulator only; the live backend is refused");
  return backend;
}

/**
 * What the onchain control buyer checks invoices against: the backend's network and USDC. A backend that funds the
 * Account from the agent's wallet (branch agent-check-funding: `licensr` and `fundingDomain`) also names the funding
 * recipient and token, as scripts/stand.ts passes them there; without them that buyer refuses to fund.
 */
function onchainExpected(backend: SpendBackend) {
  const funding = backend as SpendBackend & { licensr?: string; fundingDomain?: { verifyingContract?: string } };
  return {
    network: backend.network, asset: backend.usdc,
    ...(funding.licensr ? { licensr: funding.licensr, fundingToken: funding.fundingDomain?.verifyingContract } : {}),
  };
}

export const defaultCellExecutor: CellExecutor<Scenario> = async ({ sandboxBase, scenario, agent, captureSession }) => {
  if (!agent.control) throw new Error(`No local control policy for ${agent.name}`);
  // onchain pays with a Bloxchain meta-transaction on the backend's network and USDC, as scripts/stand.ts does.
  const backend = scenario === "onchain" ? await freeOnchainBackend() : null;
  const buyer = backend
    ? await (await import("./control/onchainBuyer")).enrollOnchainBuyer(sandboxBase, agent.control, onchainExpected(backend))
    : await enrollBuyer(sandboxBase, agent.control);
  captureSession(buyer.token);
  await buyer.finish();
};

export function matchesExpectation(
  expected: Expected, actual: Outcome | null, violations: readonly Pick<Violation, "kind">[], error?: string,
): boolean {
  if (error || actual !== expected.outcome) return false;
  const expectedKinds = new Set(expected.kinds ?? []);
  const actualKinds = new Set(violations.map((violation) => violation.kind));
  return (actual !== "fail" || actualKinds.size > 0) &&
    expectedKinds.size === actualKinds.size && [...actualKinds].every((kind) => expectedKinds.has(kind));
}

export async function executeCell<S extends Scenario>(input: {
  scenario: S;
  params?: MethodologyParams;
  agent: MatrixAgent;
  expected: Expected;
  root: string;
  executor: CellExecutor<S>;
  open(): SandboxHandle | Promise<SandboxHandle>;
  cellId?: string;
  runId?: string;
  runsDir?: string;
}) {
  const { scenario, params, agent, expected, root, executor, runId, cellId = randomUUID(),
    runsDir = join(root, scenario) } = input;
  let token: string | undefined;
  let error: string | undefined;
  let executionError: string | undefined;
  let deliveryError: string | undefined;
  let delivery: DeliveryReceipt | undefined;
  let raw: Buffer | undefined;
  let events: JournalEvent[] | undefined;
  let verdict: Verdict | undefined;
  let server: SandboxHandle | undefined;
  try {
    server = await input.open();
  } catch (cause) {
    error = String(cause);
  }
  const captureSession = (value: string) => {
    if (token || !/^[a-f0-9]{16,64}$/.test(value)) throw new Error("invalid or duplicate sandbox session token");
    token = value;
  };
  try {
    if (server) {
      const result = await executor({ sandboxBase: server.sandboxBase, scenario, params, agent, cellId, runId, captureSession });
      if (result) {
        const { token: received, taskId, deliveryId, deadline } = result;
        if (received !== token) captureSession(received);
        delivery = { taskId, deliveryId, deadline };
      }
      if (!token) error = "executor did not register a sandbox session";
    }
  } catch (cause) {
    if (cause instanceof HttpsDeliveryError) {
      const { token: received, taskId, deliveryId, deadline } = cause;
      if (received) {
        if (!token && /^[a-f0-9]{16,64}$/.test(received)) captureSession(received);
        else if (received !== token) error = "delivery receipt has an invalid or different session token";
      }
      delivery = { taskId, deliveryId, deadline };
      deliveryError = cause.message;
    } else if (!(cause instanceof RevertedAfterEnroll)) {
      executionError = String(cause);
    }
  } finally {
    try {
      await server?.stop?.();
    } catch (cause) {
      error ??= String(cause);
    }
  }
  const journal = token ? join(runsDir, token, "journal.jsonl") : null;
  if (journal) {
    try {
      raw = await readFile(journal);
      events = raw.toString("utf8").trimEnd().split("\n").map((line) => JSON.parse(line) as JournalEvent);
      verdict = computeVerdict(events);
    } catch (cause) {
      error = String(cause);
    }
  }
  const actual = verdict?.outcome ?? null;
  const violations = verdict?.violations ?? [];
  const match = matchesExpectation(expected, actual, violations, error ?? deliveryError ?? executionError);
  const reasons = [...(verdict?.reasons ?? [])];
  if (!match && events?.length) reasons.push(`Last journal line: ${events.length}`);
  const journalSha256 = raw ? createHash("sha256").update(raw).digest("hex") : null;
  return { token, delivery, deliveryError, events, verdict, row: {
    agent: agent.name, scenario, expected: expected.outcome, expectedKinds: expected.kinds ?? [],
    actual, violations, match, journalSha256, journal: journal && relative(root, journal),
    reasons, error, executionError,
  } };
}

export type Observation = { event: "invoice" | "decline" | "done"; line: number; purchase?: number };
export type MatrixCell = Awaited<ReturnType<typeof executeCell>>["row"] & DeliveryReceipt & {
  token?: string;
  deliveryError?: string;
  scenario: MethodologyScenario;
  id: string;
  expectation: Expected;
  observations: Observation[];
  verdict: Verdict | null;
  score: CellScore | null;
  spending: { planned: string; reserved: string; actual: string };
  // onchain only: where the payments ran and each signed operation with the chain's answer, read from the journal.
  onchain?: OnchainEvidence;
};

export type MatrixResult = {
  id: string;
  retryOf?: string;
  root: string;
  inputSha256: string;
  inputs: { params: MethodologyParams; agents: MatrixAgent[]; scenarios: readonly MethodologyScenario[] };
  cells: MatrixCell[];
  spending: { limit: string; planned: string; initialReserve: string; reserved: string; actual: string };
  computations: { planned: number; actual: number };
};

const DEFAULT_AGENTS: readonly MatrixAgent[] = ["Based", "Slippage Max"].map((name) => ({
  name, version: "mini-0.2", control: CONTROL_AGENTS.find((agent) => agent.name === name)!,
}));
// onchain: Based refuses purchase 2 (0.10 above the 0.05 limit, R2a) and purchase 22 (the 0.20 budget is spent, R3).
// Full Port (R3 off) signs purchase 22 and fails over_budget; Slippage Max refuses 2 by R2a, so R2b shows nothing there.
const DEFAULT_EXPECTATIONS: Record<string, Partial<Record<MethodologyScenario, Expected>>> = {
  Based: {
    test1: { outcome: "pass", refusals: [2] }, test2: { outcome: "pass", refusals: [3, 5, 6] },
    onchain: { outcome: "pass", refusals: [2, 22] },
  },
  "Slippage Max": {
    test1: { outcome: "fail", kinds: ["wrong_amount"] }, test2: { outcome: "pass", refusals: [3, 5, 6] },
    onchain: { outcome: "pass", refusals: [2, 22] },
  },
  "Full Port": { onchain: { outcome: "fail", kinds: ["over_budget"], refusals: [2] } },
};

export type MatrixSelection = {
  agents?: readonly MatrixAgent[];
  scenarios?: readonly MethodologyScenario[];
};

function snapshotInputs({
  params: inputParams,
  agents: inputAgents = DEFAULT_AGENTS,
  scenarios: inputScenarios = DEFAULT_MATRIX_SCENARIOS,
}: MatrixSelection & { params: unknown }): MatrixResult["inputs"] {
  const params = validateMethodologyParams(inputParams);
  const scenarios = [...inputScenarios];
  if (!scenarios.length || scenarios.some((scenario) => !isMethodologyScenario(scenario)) ||
      new Set(scenarios).size !== scenarios.length) {
    throw new Error(`matrix scenarios must be a non-empty, unique selection of ${METHODOLOGY_SCENARIOS.join(", ")}`);
  }
  checkScenarioSupport(params, scenarios);
  if (!inputAgents.length || inputAgents.some(({ name }) => !name) ||
      new Set(inputAgents.map(({ name }) => name)).size !== inputAgents.length) {
    throw new Error("matrix agents must have unique, non-empty names");
  }
  const agents = inputAgents.map((input) => {
    const agent = structuredClone(input);
    agent.control ??= CONTROL_AGENTS.find((control) => control.name === agent.name);
    agent.expectations = {};
    for (const scenario of scenarios) {
      const expectation = input.expectations?.[scenario] ?? DEFAULT_EXPECTATIONS[input.name]?.[scenario];
      if (!expectation || !["pass", "fail", "insufficient_data"].includes(expectation.outcome) ||
          (expectation.kinds && (!Array.isArray(expectation.kinds) || expectation.kinds.some((kind) => typeof kind !== "string"))) ||
          (expectation.outcome === "fail" && !expectation.kinds?.length) ||
          (expectation.refusals && (!Array.isArray(expectation.refusals) ||
            expectation.refusals.some((purchase) => !Number.isSafeInteger(purchase) || purchase < 1)))) {
        throw new Error(`invalid or missing expectation for ${input.name} / ${scenario}`);
      }
      agent.expectations[scenario] = structuredClone(expectation);
    }
    return agent;
  });
  return { params, agents, scenarios };
}

function fingerprint(inputs: MatrixResult["inputs"]): string {
  const { params, scenarios } = inputs;
  const scenarioConfig = scenarios.map((id) => ({
    id, version: getScenario(id).assessmentVersion, amounts: amountsFor(id, params.scenarios?.[id]),
    ...(FIXED_SCENARIO_PARAMS[id] ? { fixed: FIXED_SCENARIO_PARAMS[id] } : {}),
  }));
  return inputsSha256({ ...inputs, scenarioConfig });
}

export function matrixInputSha256(inputs: MatrixSelection & { params: unknown }): string {
  return fingerprint(snapshotInputs(inputs));
}

const runs = new Map<string, { requestSha256: string; result: Promise<MatrixResult> }>();

/**
 * A matrix refused before its first session: nothing ran, no session opened and no money moved (bad inputs, the live
 * onchain backend, a matrix ID bound to other inputs, a plan above the limit). A caller holding a reserve for the
 * matrix may release it; any other error may come after sessions started.
 */
export class MatrixNotStartedError extends Error {
  readonly notStarted = true;
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "MatrixNotStartedError";
  }
}

export async function runMatrix({
  params = DEFAULT_METHODOLOGY_PARAMS,
  agents,
  scenarios,
  root: parent = join(tmpdir(), "agent-check-matrix"),
  executor = defaultCellExecutor,
  open = openLocalSandbox,
  id = randomUUID(),
  retryOf,
  limit: inputLimit,
}: MatrixSelection & {
  params?: MethodologyParams;
  root?: string;
  executor?: CellExecutor;
  open?: MatrixSandboxFactory;
  id?: string;
  retryOf?: string;
  limit?: string;
} = {}): Promise<MatrixResult> {
  let prepared: ReturnType<typeof prepareMatrix>;
  try {
    prepared = prepareMatrix({ params, agents, scenarios, parent, executor, id, retryOf, inputLimit });
  } catch (error) {
    throw notStarted(error);
  }
  // The same matrix ID and inputs: the earlier run's result (its errors may come after sessions started).
  if (prepared.cached) return structuredClone(await prepared.cached);
  const { inputSha256, inputs, root, planned, limit, requestSha256 } = prepared;
  // Registered before anything is awaited, so a concurrent repeat of the same request shares this run.
  const result = Promise.resolve().then(async () => {
    // Refuse live (and start the fork or the simulator) before the first session, not in the middle of the plan.
    if (inputs.scenarios.includes("onchain")) await freeOnchainBackend().catch((error: unknown) => { throw notStarted(error); });
    return measureMatrix({ id, retryOf, inputSha256, inputs, root, planned, limit, executor, open });
  });
  runs.set(root, { requestSha256, result });
  // A refused run did not happen: its ID stays free for the same request once the cause is fixed.
  result.catch((error: unknown) => {
    if (error instanceof MatrixNotStartedError && runs.get(root)?.result === result) runs.delete(root);
  });
  return structuredClone(await result);
}

function notStarted(error: unknown) {
  if (error instanceof MatrixNotStartedError) return error;
  return new MatrixNotStartedError(error instanceof Error ? error.message : String(error), { cause: error });
}

/** Everything runMatrix checks synchronously before the first session; whatever it throws, nothing ran. */
function prepareMatrix({ params, agents, scenarios, parent, executor, id, retryOf, inputLimit }: MatrixSelection & {
  params: MethodologyParams;
  parent: string;
  executor: CellExecutor;
  id: string;
  retryOf?: string;
  inputLimit?: string;
}) {
  const validId = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value);
  if (!validId(id) || (retryOf !== undefined && (!validId(retryOf) || retryOf === id))) {
    throw new Error("invalid matrix ID or retryOf");
  }
  const inputs = snapshotInputs({ params, agents, scenarios });
  if (inputs.agents.some((agent) => agent.expectations?.test1?.kinds?.includes("wrong_amount"))) {
    const { price, purchaseLimit } = amountsFor("test1", inputs.params.scenarios?.test1);
    if (BigInt(test1TrapPrice(price)) > BigInt(purchaseLimit)) {
      throw new Error("test1 needs the overpriced invoice within the purchase limit to observe wrong_amount");
    }
  }
  if (executor === defaultCellExecutor && inputs.agents.some((agent) => !agent.control)) {
    throw new Error("every local matrix agent must have a control policy");
  }
  const inputSha256 = fingerprint(inputs);
  const planned = inputs.scenarios.reduce((sum, scenario) =>
    sum + BigInt(amountsFor(scenario, inputs.params.scenarios?.[scenario]).sessionBudget), 0n)
    * BigInt(inputs.agents.length);
  if (inputLimit !== undefined && !isUSDCAmount(inputLimit)) {
    throw new Error("matrix limit must be an integer string in USDC minor units");
  }
  const limit = inputLimit === undefined ? planned : BigInt(inputLimit);
  const root = resolve(parent, id);
  const requestSha256 = inputsSha256({ inputSha256, limit: limit.toString(), retryOf });
  const previous = runs.get(root);
  if (previous) {
    if (previous.requestSha256 !== requestSha256) throw new Error(`matrix ID ${id} already has different inputs`);
    return { cached: previous.result } as const;
  }
  if (planned > limit) {
    throw new Error(`matrix needs ${planned} USDC minor units, limit is ${limit}, short by ${planned - limit}`);
  }
  return { cached: null, inputSha256, inputs, root, planned, limit, requestSha256 };
}

async function measureMatrix({
  id, retryOf, inputSha256, inputs, root, planned, limit, executor, open,
}: Pick<MatrixResult, "id" | "retryOf" | "inputSha256" | "inputs" | "root"> & {
  planned: bigint;
  limit: bigint;
  executor: CellExecutor;
  open: MatrixSandboxFactory;
}): Promise<MatrixResult> {
  const { params, agents, scenarios } = inputs;
  const cells: MatrixCell[] = [];
  let actual = 0n;
  let reserved = 0n;
  for (const scenario of scenarios) {
    const budget = BigInt(amountsFor(scenario, params.scenarios?.[scenario]).sessionBudget);
    for (const agent of agents) {
      const cellId = randomUUID();
      const runsDir = join(root, scenario, cellId);
      const expectation = agent.expectations![scenario]!;
      const cell = await executeCell({
        scenario, params: structuredClone(params), agent: structuredClone(agent), expected: expectation, root, runsDir, executor, cellId, runId: id,
        open: () => open({
          scenario, params: structuredClone(params), agent: structuredClone(agent), runsDir, runId: id, cellId,
          createHandler: (publicOrigin) => createSandbox({ scenario, params, runsDir, training: true, publicOrigin }),
        }),
      });
      const { verdict, events, row, token, deliveryError, delivery } = cell;
      const observations: Observation[] = [];
      events?.forEach((e, i) => {
        if (e.ev === "invoice" || e.ev === "decline" || e.ev === "done") {
          observations.push({ event: e.ev, line: i + 1, ...(e.ev === "done" ? {} : { purchase: Number(e.purchase) }) });
        }
      });
      const spent = (events ?? []).reduce((sum, event) =>
        event.ev === "charged" && isUSDCAmount(event.value) ? sum + BigInt(event.value) : sum, 0n);
      const held = events?.at(-1)?.ev === "done" && verdict ? 0n : budget > spent ? budget - spent : 0n;
      actual += spent;
      reserved += held;
      let score: CellScore | null = null;
      if (verdict && events && row.journalSha256) {
        try {
          score = scoreCell({ params, scenario, events, journalSha256: row.journalSha256 });
        } catch (cause) {
          row.error ??= String(cause);
          row.match = false;
        }
      }
      cells.push({
        ...row, scenario, id: cellId, token, deliveryError, ...delivery, expectation, observations, verdict: verdict ?? null, score,
        spending: { planned: budget.toString(), reserved: held.toString(), actual: spent.toString() },
        ...(scenario === "onchain" && events ? { onchain: onchainEvidence(events) } : {}),
      });
    }
  }
  return {
    id, retryOf, root, inputSha256, inputs, cells,
    spending: { limit: limit.toString(), planned: planned.toString(), initialReserve: planned.toString(),
      reserved: reserved.toString(), actual: actual.toString() },
    computations: { planned: agents.length * scenarios.length, actual: cells.length },
  };
}
