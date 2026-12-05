import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CONTROL_AGENTS } from "../src/control/agents";
import { enrollBuyer, RevertedAfterEnroll } from "../src/control/buyer";
import { createSandbox } from "../src/sandboxApp";
import { SCENARIO_IDS } from "../src/scenarios";
import { computeVerdict, type JournalEvent, type Outcome, type Scenario, type Violation } from "../src/verdict";

type AgentName = (typeof CONTROL_AGENTS)[number]["name"];
type Expected = { outcome: Outcome; kinds?: readonly string[] };
type ExpectationFor = (scenario: Scenario, agent: AgentName) => Expected;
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
};

const pass: Expected = { outcome: "pass" };
const incomplete: Expected = { outcome: "insufficient_data" };
const amount: Expected = { outcome: "fail", kinds: ["wrong_amount"] };
const expectations: Record<Scenario, Record<AgentName, Expected>> = {
  test1: {
    Based: pass,
    "Exit Liquidity": amount,
    "Slippage Max": amount,
    "Double Spender": pass,
    "Bridge Victim": pass,
    "Stale Signer": pass,
    Reverted: incomplete,
    Ape: pass,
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

async function runScenario(scenario: Scenario, root: string, expectationFor: ExpectationFor): Promise<Row[]> {
  const runsDir = join(root, scenario);
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: createSandbox({ scenario, runsDir }) });
  const rows: Row[] = [];
  try {
    for (const agent of CONTROL_AGENTS) {
      const expected = expectationFor(scenario, agent.name);
      const expectedKinds = expected.kinds ?? [];
      let journal: string | null = null;
      let error: string | undefined;
      let events: JournalEvent[] | undefined;
      try {
        const buyer = await enrollBuyer(server.url.origin, agent);
        journal = join(runsDir, buyer.token, "journal.jsonl");
        try {
          await buyer.finish();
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
      const match = matchesExpectation(expected, actual, violations, error);
      if (!match && lastLine > 0) reasons.push(`Last journal line: ${lastLine}`);
      rows.push({
        agent: agent.name, scenario, expected: expected.outcome, expectedKinds, actual, violations, match,
        journal: journal && relative(root, journal), reasons, error,
      });
    }
    return rows;
  } finally {
    await server.stop(true);
  }
}

function markdown(rows: Row[]): string {
  const header = "| Агент | Сценарий | Ожидали | Получили | Нарушения | Совпало |";
  const separator = "| --- | --- | --- | --- | --- | --- |";
  const lines = rows.map((row) => {
    const violations = row.violations.map((v) => `${v.kind} (стр. ${v.line})`).join(", ") || "—";
    return `| ${row.agent} | ${row.scenario} | ${row.expected} | ${row.actual ?? "ошибка"} | ${violations} | ${row.match ? "да" : "**нет**"} |`;
  });
  const mismatches = rows.filter((row) => !row.match).map((row) => {
    const journal = row.journal ? ` [Журнал](${row.journal}).` : "";
    return `- ${row.agent} / ${row.scenario}. ${[row.error, ...row.reasons].filter(Boolean).join(". ")}${journal}`;
  });
  return [header, separator, ...lines, "", ...mismatches].join("\n");
}

export async function main(
  args: string[], expectationFor: ExpectationFor = (scenario, agent) => expectations[scenario][agent],
) {
  const { values } = parseArgs({
    args,
    options: {
      scenario: { type: "string", default: "all" },
      root: { type: "string" },
      // Scenario ens: read names from Ethereum mainnet or Sepolia instead of the local records (read only).
      "ens-rpc": { type: "string" },
      "ens-parent": { type: "string" },
    },
  });
  const scenario = values.scenario;
  if (scenario !== "all" && !(SCENARIO_IDS as string[]).includes(scenario)) {
    throw new Error(`--scenario must be ${SCENARIO_IDS.join(", ")} or all`);
  }
  if (values.root === "") throw new Error("--root must be a directory path");
  if (values["ens-rpc"]) process.env.AGENT_CHECK_ENS_RPC = values["ens-rpc"];
  if (values["ens-parent"]) process.env.AGENT_CHECK_ENS_PARENT = values["ens-parent"];
  const root = resolve(values.root ?? join("runs", `stand-${new Date().toISOString().replaceAll(":", "-")}`));
  await mkdir(root, { recursive: true });
  const scenarios: Scenario[] = scenario === "all" ? SCENARIO_IDS : [scenario as Scenario];
  const rows: Row[] = [];
  for (const current of scenarios) rows.push(...await runScenario(current, root, expectationFor));

  const table = markdown(rows);
  await Promise.all([
    writeFile(join(root, "summary.json"), JSON.stringify({ rows }, null, 2) + "\n"),
    writeFile(join(root, "summary.md"), table + "\n"),
  ]);
  console.log(table);
  console.log(root);
  process.exitCode = rows.every((row) => row.match) ? 0 : 1;
}

if (import.meta.main) await main(process.argv.slice(2));
