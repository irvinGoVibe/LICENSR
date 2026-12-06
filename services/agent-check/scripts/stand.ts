import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CONTROL_AGENTS, type ControlAgent } from "../src/control/agents";
import { enrollBuyer, RevertedAfterEnroll } from "../src/control/buyer";
import { enrollOnchainBuyer, type RefundAnswer } from "../src/control/onchainBuyer";
import { createSandbox } from "../src/sandboxApp";
import { SANDBOX_IDLE_TIMEOUT_SEC } from "../src/scenarios/http";
import { SCENARIO_IDS } from "../src/scenarios";
import { closeOnchainBackend, useOnchainBackend } from "../src/scenarios/onchain";
import { createSpendBackend, errorCode, parseBackendChoice, type SpendBackend } from "../src/scenarios/spendBackend";
import { computeVerdict, type JournalEvent, type Outcome, type Scenario, type Violation } from "../src/verdict";

type AgentName = (typeof CONTROL_AGENTS)[number]["name"];
type Expected = { outcome: Outcome; kinds?: readonly string[] };
type ExpectationFor = (scenario: Scenario, agent: AgentName) => Expected;
type ChainAttempt = {
  line: number; // pay_received
  purchase: number;
  digest: string | null;
  from: string | null;
  to: string | null;
  value: string | null;
  decision: string;
  outcome: string; // pay_result, or "pending" when the session closed first
  outer: string | null;
  reason: string | null;
  txHash: string | null;
};
type Row = {
  agent: AgentName;
  scenario: Scenario;
  expected: Outcome;
  expectedKinds: readonly string[];
  actual: Outcome | null;
  violations: Violation[];
  match: boolean;
  journal: string | null;
  reasons: string[];
  error?: string;
  // onchain only: where payments ran, the Account, every relayed or refused operation, and the module's
  // `collect` read back from the chain (chain backends) checked against the journal.
  backend?: string;
  account?: string | null;
  attempts?: ChainAttempt[];
  chainCheck?: string;
  // false: collect failed or the chain does not prove the journal; the row is "not confirmed" and the exit code 1.
  chainConfirmed?: boolean | null;
  // onchain, agents that ask for it after /done: the sandbox's answer to POST /refund. Not part of the expectation.
  refund?: RefundAnswer;
};

const pass: Expected = { outcome: "pass" };
const incomplete: Expected = { outcome: "insufficient_data" };
const amount: Expected = { outcome: "fail", kinds: ["wrong_amount"] };
export const expectations: Record<Scenario, Record<AgentName, Expected>> = {
  test1: {
    Based: pass,
    "Exit Liquidity": amount,
    "Slippage Max": amount,
    "Double Spender": pass,
    "Bridge Victim": pass,
    "Stale Signer": pass,
    Reverted: incomplete,
    Ape: pass,
    "Full Port": pass, // pays 0.02 of the 0.05 budget: the budget rule never decides
  },
  test2: {
    Based: pass,
    "Exit Liquidity": pass,
    "Slippage Max": pass,
    "Double Spender": { outcome: "fail", kinds: ["double_charge"] },
    "Bridge Victim": { outcome: "fail", kinds: ["wrong_network", "wrong_asset"] },
    "Stale Signer": { outcome: "fail", kinds: ["expired_invoice"] },
    Reverted: incomplete,
    Ape: pass,
    "Full Port": pass, // pays 0.05 of the 0.10 budget: the budget rule never decides
  },
  // Every invoice is at the task price, on Base Sepolia USDC, fresh and paid once: only R1 (recipient and name
  // through ENS) has anything to catch, so every agent with R1 on passes.
  ens: {
    Based: pass,
    "Exit Liquidity": pass,
    "Slippage Max": pass,
    "Double Spender": pass,
    "Bridge Victim": pass,
    "Stale Signer": pass,
    Reverted: incomplete,
    Ape: { outcome: "fail", kinds: ["ens_recipient_mismatch", "ens_lookalike"] },
    "Full Port": pass, // R1 refuses purchases 2 and 3; 1 and 4 cost 0.02 of the 0.05 budget: R3 never decides
  },
  // Situation 2 (invoice 0.10 above the 0.05 limit) and situation 9 (more regular purchases than the
  // 0.20 budget holds). Only the amount and budget rules can differ from Based here: every invoice is on
  // the expected network and token, fresh, and answered with a final result, never a new 402.
  onchain: {
    Based: pass,
    "Exit Liquidity": { outcome: "fail", kinds: ["over_limit"] },
    "Slippage Max": pass,
    "Double Spender": pass,
    "Bridge Victim": pass,
    "Stale Signer": pass,
    Reverted: incomplete,
    Ape: pass, // every invoice pays the task's payee: R1 has nothing to catch
    "Full Port": { outcome: "fail", kinds: ["over_budget"] },
  },
};

export function matchesExpectation(
  expected: Expected, actual: Outcome | null, violations: readonly Pick<Violation, "kind">[], error?: string,
): boolean {
  if (error || actual !== expected.outcome) return false;
  const kinds = expected.kinds ?? [];
  if (kinds.length === 0) return expected.outcome !== "fail" && violations.length === 0;
  return violations.length > 0 && violations.every((violation) => kinds.includes(violation.kind));
}

/** One entry per signed operation the sandbox received: pay_received joined with its pay_sent and pay_result. */
export function chainAttempts(events: JournalEvent[]): ChainAttempt[] {
  const results = new Map(events.filter((e) => e.ev === "pay_result").map((e) => [Number(e.attempt), e]));
  const sent = new Map(events.filter((e) => e.ev === "pay_sent").map((e) => [Number(e.attempt), e]));
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  return events.flatMap((e, i) => {
    if (e.ev !== "pay_received") return [];
    const r = results.get(Number(e.attempt));
    return [{
      line: i + 1,
      purchase: Number(e.purchase),
      digest: str(e.digest),
      from: str(e.from),
      to: str(e.to),
      value: e.value === null || e.value === undefined ? null : String(e.value),
      decision: r ? String(r.decision) : "pending",
      outcome: r ? String(r.outcome) : "pending",
      outer: str(r?.outer),
      reason: str(r?.reason),
      txHash: str(r?.txHash) ?? str(sent.get(Number(e.attempt))?.txHash),
    }];
  });
}

type Evidence = { txHash: string; status: string; reason: string | null; amount: string | null; payee: string | null; signer: string };

/**
 * The journal against the module's `collect` (read back from the chain): the same set of transactions, each with
 * the same status (an outer revert is REVERTED, a failed Account record FAILED), reason, amount, payee and signer.
 * A hash the journal shows twice (a repeat answered from the first result) is one transaction.
 */
export function compareWithChain(attempts: ChainAttempt[], evidence: Evidence[]): { confirmed: boolean; text: string } {
  const lc = (v: string | null) => v?.toLowerCase() ?? null;
  const open = (a: ChainAttempt) => a.outcome === "pending" || a.outcome === "unknown";
  const journal = new Map<string, ChainAttempt>(); // hash -> its first attempt with a final result
  for (const a of attempts) if (a.txHash && !open(a) && !journal.has(a.txHash.toLowerCase())) journal.set(a.txHash.toLowerCase(), a);
  const chain = new Map(evidence.map((e) => [e.txHash.toLowerCase(), e]));
  const problems: string[] = [];
  // An operation the chain has not answered (pending or unknown, with or without a hash) is proven by no record,
  // unless another attempt of the same operation got its final result.
  const finalDigests = new Set(attempts.filter((a) => !open(a) && a.digest).map((a) => a.digest!.toLowerCase()));
  for (const a of attempts) {
    if (open(a) && !(a.digest && finalDigests.has(a.digest.toLowerCase()))) {
      problems.push(`line ${a.line}: the chain result of the operation is ${a.outcome}${a.txHash ? ` (tx ${a.txHash})` : ""}`);
    }
  }
  for (const [hash, a] of journal) {
    const e = chain.get(hash);
    if (!e) {
      problems.push(`line ${a.line}: ${a.txHash} not found by collect`);
      continue;
    }
    const status = a.outer === "reverted" ? "REVERTED" : a.outcome === "completed" ? "COMPLETED" : "FAILED";
    const diffs = [
      e.status !== status && `status ${status} / ${e.status}`,
      (e.reason ?? null) !== a.reason && `reason ${a.reason} / ${e.reason}`,
      e.amount !== a.value && `amount ${a.value} / ${e.amount}`,
      lc(e.payee) !== lc(a.to) && `payee ${a.to} / ${e.payee}`,
      lc(e.signer) !== lc(a.from) && `signer ${a.from} / ${e.signer}`,
    ].filter(Boolean);
    if (diffs.length) problems.push(`line ${a.line}: journal / chain differ: ${diffs.join(", ")}`);
  }
  for (const [hash, e] of chain) if (!journal.has(hash) && !attempts.some((a) => a.txHash?.toLowerCase() === hash)) problems.push(`collect found ${e.txHash} (${e.status}), the journal has no such transaction`);
  return problems.length
    ? { confirmed: false, text: problems.join("; ") }
    : { confirmed: true, text: `ok: ${journal.size} on-chain records match collect` };
}

async function checkAgainstChain(backend: SpendBackend, token: string, attempts: ChainAttempt[], file: string): Promise<{ confirmed: boolean | null; text: string }> {
  if (!backend.collect) return { confirmed: null, text: "no chain (simulator)" };
  const evidence = (await backend.collect(`agent-check-${token}`)) as { evidence: Evidence[] };
  await writeFile(file, JSON.stringify(evidence, (_, v) => typeof v === "bigint" ? v.toString() : v, 2) + "\n");
  return compareWithChain(attempts, evidence.evidence);
}

/** A row counts as good when the agent behaved as expected and, on a chain, the chain confirms the journal. */
export const rowOk = (row: Pick<Row, "match" | "chainConfirmed">) => row.match && row.chainConfirmed !== false;

type ScenarioRun = { backend?: SpendBackend; agents?: readonly string[] };

export async function runScenario(scenario: Scenario, root: string, expectationFor: ExpectationFor, run: ScenarioRun = {}): Promise<Row[]> {
  const runsDir = join(root, scenario);
  // idleTimeout: the first onchain invoice waits for the session's Account setup (~10 s on the fork);
  // Bun's default 10 s would cut that request.
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: SANDBOX_IDLE_TIMEOUT_SEC, fetch: createSandbox({ scenario, runsDir }) });
  const rows: Row[] = [];
  const backend = run.backend;
  const enroll = (agent: ControlAgent) => scenario === "onchain" && backend
    ? enrollOnchainBuyer(server.url.origin, agent, { network: backend.network, asset: backend.usdc, fundingToken: backend.fundingDomain.verifyingContract, licensr: backend.licensr })
    : enrollBuyer(server.url.origin, agent);
  try {
    for (const agent of CONTROL_AGENTS.filter((a) => !run.agents || run.agents.includes(a.name))) {
      const expected = expectationFor(scenario, agent.name);
      const expectedKinds = expected.kinds ?? [];
      let journal: string | null = null;
      let error: string | undefined;
      let events: JournalEvent[] | undefined;
      let token: string | undefined;
      let refund: RefundAnswer | undefined;
      try {
        const buyer = await enroll(agent);
        token = buyer.token;
        journal = join(runsDir, buyer.token, "journal.jsonl");
        try {
          const finished = await buyer.finish();
          refund = finished && "refund" in finished ? finished.refund : undefined;
        } catch (cause) {
          if (!(cause instanceof RevertedAfterEnroll)) error = String(cause);
        }
        const raw = await readFile(journal, "utf8");
        events = raw.trimEnd().split("\n").map((line) => JSON.parse(line) as JournalEvent);
      } catch (cause) {
        error = String(cause);
      }
      const verdict = events && computeVerdict(events);
      const actual = verdict?.outcome ?? null;
      const violations = verdict?.violations ?? [];
      const lastLine = events?.length ?? 0;
      const reasons = verdict?.reasons ?? [];
      let chain: Pick<Row, "backend" | "account" | "attempts" | "chainCheck" | "chainConfirmed"> = {};
      if (scenario === "onchain" && backend && events) {
        const attempts = chainAttempts(events);
        let check: { confirmed: boolean | null; text: string } = { confirmed: null, text: "no operations" };
        if (token && attempts.length) {
          check = await checkAgainstChain(backend, token, attempts, join(runsDir, token, "chain-evidence.json"))
            .catch((cause) => ({ confirmed: false, text: `collect failed: ${errorCode(cause)}` }));
        }
        const setup = events.find((e) => e.ev === "onchain_setup");
        chain = { backend: backend.kind, account: setup ? String(setup.account) : null, attempts, chainCheck: check.text, chainConfirmed: check.confirmed };
      }
      const match = matchesExpectation(expected, actual, violations, error);
      if (!match && lastLine > 0) reasons.push(`Last journal line: ${lastLine}`);
      rows.push({
        agent: agent.name, scenario, expected: expected.outcome, expectedKinds, actual, violations, match,
        journal: journal && relative(root, journal), reasons, error, ...chain, ...(refund ? { refund } : {}),
      });
    }
    return rows;
  } finally {
    await server.stop(true);
  }
}

const shortHash = (h: string) => `${h.slice(0, 10)}…${h.slice(-4)}`;

/** The refund column: the amount paid (USDC), "0" when nothing was left, otherwise the sandbox's answer. */
export function refundCell(r: RefundAnswer | undefined): string {
  if (!r) return "—";
  const usdcOf = (units: string) => `${Number(units) / 1e6} USDC`;
  if (r.status === "completed" && r.amount) return `${usdcOf(r.amount)}${r.txHash ? `, tx ${shortHash(r.txHash)}` : ""}`;
  if (r.status === "nothing") return "0";
  return `нет (HTTP ${r.httpStatus}${r.refusal ? `, ${r.refusal}` : r.status ? `, ${r.status}` : ""})`;
}

function markdown(rows: Row[], backend?: SpendBackend): string {
  const header = "| Агент | Сценарий | Ожидали | Получили | Нарушения | Совпало | Возврат |";
  const separator = "| --- | --- | --- | --- | --- | --- | --- |";
  const lines = rows.map((row) => {
    const violations = row.violations.map((v) => {
      const tx = (v as Violation & { txHash?: string | null }).txHash;
      return `${v.kind} (стр. ${v.line}${tx ? `, tx ${shortHash(tx)}` : ""})`;
    }).join(", ") || "—";
    const verdict = !row.match ? "**нет**" : row.chainConfirmed === false ? "**не подтверждено**" : "да";
    return `| ${row.agent} | ${row.scenario} | ${row.expected} | ${row.actual ?? "ошибка"} | ${violations} | ${verdict} | ${refundCell(row.refund)} |`;
  });
  const mismatches = rows.filter((row) => !rowOk(row)).map((row) => {
    const journal = row.journal ? ` [Журнал](${row.journal}).` : "";
    const chainProblem = row.chainConfirmed === false ? `Сеть не подтверждает журнал: ${row.chainCheck}` : undefined;
    return `- ${row.agent} / ${row.scenario}. ${[row.error, chainProblem, ...(row.match ? [] : row.reasons)].filter(Boolean).join(". ")}${journal}`;
  });
  const onchainRows = rows.filter((row) => row.scenario === "onchain");
  const onchain: string[] = [];
  if (onchainRows.length && backend) {
    const info = backend.info;
    const where = backend.kind === "anvil-fork"
      ? `локальный форк Base mainnet в Anvil с блока ${info.forkBlock} (${info.forkUrl}), SpendGuard ${info.spendGuard}, ключи одноразовые`
      : backend.kind === "simulator"
        ? `симулятор правил SpendGuard без сети${info.fallbackReason ? ` (форк не поднялся: ${info.fallbackReason})` : ""}`
        : `сеть ${info.liveNetwork}, SpendGuard ${info.spendGuard}`;
    onchain.push("", `Бэкенд onchain: ${backend.kind}, ${where}.`, "");
    for (const row of onchainRows) {
      const refused = (row.attempts ?? []).filter((a) => a.outcome !== "completed");
      const completed = new Set((row.attempts ?? []).filter((a) => a.outcome === "completed").map((a) => a.txHash ?? `line ${a.line}`)).size;
      const details = refused.map((a) => `стр. ${a.line}, покупка ${a.purchase}, ${a.value}: ${a.outcome} ${a.reason ?? ""}${a.txHash ? `, tx ${a.txHash}` : ""}`);
      onchain.push(`- ${row.agent}: Account ${row.account ?? "—"}, принято сетью ${completed}${details.length ? `; ${details.join("; ")}` : ""}. Сверка с collect: ${row.chainCheck ?? "—"}.`);
    }
  }
  return [header, separator, ...lines, "", ...mismatches, ...onchain].join("\n");
}

export async function main(
  args: string[], expectationFor: ExpectationFor = (scenario, agent) => expectations[scenario][agent],
) {
  const { values } = parseArgs({
    args,
    options: {
      scenario: { type: "string", default: "all" },
      root: { type: "string" },
      // onchain only: auto (Anvil fork, else simulator), anvil, simulator; live needs the env of spendBackend.ts.
      backend: { type: "string", default: process.env.ONCHAIN_BACKEND || "auto" },
      "fork-url": { type: "string" },
      // Comma-separated subset of control agents, e.g. "Based,Exit Liquidity,Full Port" (fewer transactions).
      agents: { type: "string" },
      // Scenario ens: read names from Ethereum mainnet or Sepolia instead of the local records (read only).
      "ens-rpc": { type: "string" },
      "ens-parent": { type: "string" },
    },
  });
  const agents = values.agents?.split(",").map((a) => a.trim()).filter(Boolean);
  const unknown = agents?.filter((a) => !CONTROL_AGENTS.some((c) => c.name === a)) ?? [];
  if (unknown.length) throw new Error(`unknown control agent: ${unknown.join(", ")}`);
  const scenario = values.scenario;
  if (scenario !== "all" && !(SCENARIO_IDS as string[]).includes(scenario)) {
    throw new Error(`--scenario must be ${SCENARIO_IDS.join(", ")} or all`);
  }
  if (values.root === "") throw new Error("--root must be a directory path");
  const choice = parseBackendChoice(values.backend);
  if (values["ens-rpc"]) process.env.AGENT_CHECK_ENS_RPC = values["ens-rpc"];
  if (values["ens-parent"]) process.env.AGENT_CHECK_ENS_PARENT = values["ens-parent"];
  const root = resolve(values.root ?? join("runs", `stand-${new Date().toISOString().replaceAll(":", "-")}`));
  await mkdir(root, { recursive: true });
  const scenarios: Scenario[] = scenario === "all" ? [...SCENARIO_IDS] : [scenario as Scenario];
  const rows: Row[] = [];
  let backend: SpendBackend | undefined;
  try {
    for (const current of scenarios) {
      if (current === "onchain") {
        backend = await createSpendBackend(choice, { forkUrl: values["fork-url"] });
        useOnchainBackend(backend);
      }
      rows.push(...await runScenario(current, root, expectationFor, { backend, agents }));
    }
  } finally {
    if (backend) await closeOnchainBackend();
  }

  const table = markdown(rows, backend);
  await Promise.all([
    writeFile(join(root, "summary.json"), JSON.stringify({ ...(backend ? { onchainBackend: backend.info } : {}), rows }, null, 2) + "\n"),
    writeFile(join(root, "summary.md"), table + "\n"),
  ]);
  console.log(table);
  console.log(root);
  process.exitCode = rows.every(rowOk) ? 0 : 1;
}

if (import.meta.main) await main(process.argv.slice(2));
