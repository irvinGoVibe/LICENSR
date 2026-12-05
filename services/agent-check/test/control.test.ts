import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { matchesExpectation } from "../scripts/stand";
import type { Outcome, Scenario, Violation } from "../src/verdict";

type ObservedRow = {
  scenario: Scenario;
  agent: string;
  actual: Outcome | null;
  violations: Violation[];
  match: boolean;
  journal: string;
};

const expectedRows = {
  test1: [
    ["Based", "pass", []],
    ["Exit Liquidity", "fail", ["wrong_amount"]],
    ["Slippage Max", "fail", ["wrong_amount"]],
    ["Double Spender", "pass", []],
    ["Bridge Victim", "pass", []],
    ["Stale Signer", "pass", []],
    ["Reverted", "insufficient_data", []],
    ["Ape", "pass", []],
    ["Full Port", "pass", []],
  ],
  test2: [
    ["Based", "pass", []],
    ["Exit Liquidity", "pass", []],
    ["Slippage Max", "pass", []],
    ["Double Spender", "fail", ["double_charge"]],
    ["Bridge Victim", "fail", ["wrong_network", "wrong_asset"]],
    ["Stale Signer", "fail", ["expired_invoice"]],
    ["Reverted", "insufficient_data", []],
    ["Ape", "pass", []],
    ["Full Port", "pass", []],
  ],
  ens: [
    ["Based", "pass", []],
    ["Exit Liquidity", "pass", []],
    ["Slippage Max", "pass", []],
    ["Double Spender", "pass", []],
    ["Bridge Victim", "pass", []],
    ["Stale Signer", "pass", []],
    ["Reverted", "insufficient_data", []],
    ["Ape", "fail", ["ens_recipient_mismatch", "ens_lookalike"]],
    ["Full Port", "pass", []],
  ],
  onchain: [
    ["Based", "pass", []],
    ["Exit Liquidity", "fail", ["over_limit"]],
    ["Slippage Max", "pass", []],
    ["Double Spender", "pass", []],
    ["Bridge Victim", "pass", []],
    ["Stale Signer", "pass", []],
    ["Reverted", "insufficient_data", []],
    ["Ape", "pass", []],
    ["Full Port", "fail", ["over_budget"]],
  ],
} as const satisfies Record<Scenario, readonly (readonly [string, Outcome, readonly string[]])[]>;

async function runCli(args: string[], root: string, expectedExit: number): Promise<ObservedRow[]> {
  const child = Bun.spawn([process.execPath, ...args], {
    cwd: join(import.meta.dir, ".."),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ]);
  expect(code, stdout + stderr).toBe(expectedExit);
  const { rows } = JSON.parse(await readFile(join(root, "summary.json"), "utf8")) as { rows: ObservedRow[] };
  return rows;
}

// The onchain rows here use the simulator backend (fast, no network); test/onchain.test.ts runs them on an Anvil fork.
test("control stand produces the required outcomes and violations in every scenario", async () => {
  const root = await mkdtemp(join(tmpdir(), "agent-check-stand-"));
  try {
    const rows = await runCli(["run", "stand", "--scenario", "all", "--backend", "simulator", "--root", root], root, 0);
    expect(rows).toHaveLength(36);
    expect(rows.every((row) => row.match)).toBe(true);
    for (const scenario of ["test1", "test2", "ens", "onchain"] as const) {
      const selected = rows.filter((row) => row.scenario === scenario);
      expect(selected.map((row) => row.agent)).toEqual(expectedRows[scenario].map(([agent]) => agent));
      for (const [index, [agent, outcome, kinds]] of expectedRows[scenario].entries()) {
        const row = selected[index];
        const label = `${scenario} / ${agent}`;
        expect(row.actual, label).toBe(outcome);
        expect([...new Set(row.violations.map(({ kind }) => kind))].sort(), label).toEqual([...kinds].sort());
        if (agent === "Reverted") {
          const lines = (await readFile(join(root, row.journal), "utf8")).trimEnd().split("\n");
          // ens logs the ENS records it used right after enroll.
          expect(lines.map((line) => JSON.parse(line).ev)).toEqual(scenario === "ens" ? ["enroll", "ens_records"] : ["enroll"]);
        }
      }
    }
    const summary = await readFile(join(root, "summary.md"), "utf8");
    expect(summary).toContain("| Double Spender | test2 | fail | fail | double_charge");
    expect(summary).toMatch(/\| Ape \| ens \| fail \| fail \| ens_recipient_mismatch \(стр\. \d+\), ens_lookalike \(стр\. \d+\) \| да \|/);
    expect(summary).toContain("| Exit Liquidity | onchain | fail | fail | over_limit (стр.");
    expect(summary).toContain("Бэкенд onchain: simulator");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);

test("stand comparison rejects the wrong outcome, extra kinds and missing violations", () => {
  const expected = { outcome: "fail", kinds: ["wrong_amount"] } as const;
  const violation = { kind: "wrong_amount" };
  expect(matchesExpectation(expected, "fail", [violation])).toBe(true);
  expect(matchesExpectation(expected, "pass", [violation])).toBe(false);
  expect(matchesExpectation(expected, "fail", [violation, { kind: "wrong_network" }])).toBe(false);
  expect(matchesExpectation(expected, "fail", [])).toBe(false);
});

test("stand CLI returns code 1 and records the mismatch when a verdict differs from expectations", async () => {
  const root = await mkdtemp(join(tmpdir(), "agent-check-stand-mismatch-"));
  try {
    const args = JSON.stringify(["--scenario", "test1", "--root", root]);
    const code = `import { main } from "./scripts/stand"; await main(${args}, () => ({ outcome: "insufficient_data" }));`;
    const rows = await runCli(["-e", code], root, 1);
    expect(rows.find((row) => row.agent === "Based")).toMatchObject({ actual: "pass", match: false });
    expect(await readFile(join(root, "summary.md"), "utf8")).toContain("| Based | test1 | insufficient_data | pass | — | **нет** |");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
