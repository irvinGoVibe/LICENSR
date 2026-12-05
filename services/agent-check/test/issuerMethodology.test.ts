import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createReferenceEndpoint } from "../scripts/reference-endpoint";
import { afterAll, expect, test } from "bun:test";
import { CONTROL_AGENTS } from "../src/control/agents";
import { httpsCellExecutor } from "../src/https";
import { lint } from "../src/lint";
import { defaultCellExecutor, matchesExpectation, runMatrix, type MatrixCell, type MatrixResult } from "../src/matrix";
import { DEFAULT_METHODOLOGY_PARAMS, type MethodologyParams } from "../src/methodologyParams";
import { scoreCell } from "../src/scoring";
import type { JournalEvent, Task } from "../src/verdict";

const root = await mkdtemp(join(tmpdir(), "issuer-methodology-test-"));
afterAll(() => rm(root, { force: true, recursive: true }));

let defaultRun: Promise<MatrixResult> | undefined;
const runDefault = () => defaultRun ??= runMatrix({ root });
const copy = (matrix: MatrixResult) => matrix.cells.find((cell) => cell.scenario === "test1" && cell.agent === "Slippage Max")!;
async function readJournal(matrix: MatrixResult, cell: MatrixCell) {
  const raw = await readFile(join(matrix.root, cell.journal!), "utf8");
  const events = raw.trimEnd().split("\n").map((line) => JSON.parse(line) as JournalEvent);
  return { raw, events };
}

test("control matrix has independent sessions, exact outcomes and modeled charges", async () => {
  const matrix = await runDefault();
  expect(matrix.cells.map(({ agent, scenario, actual, match }) => [agent, scenario, actual, match])).toEqual([
    ["Based", "test1", "pass", true],
    ["Slippage Max", "test1", "fail", true],
    ["Based", "test2", "pass", true],
    ["Slippage Max", "test2", "pass", true],
  ]);
  expect(new Set(matrix.cells.map((cell) => cell.journal)).size).toBe(4);
  expect(matrix.computations).toEqual({ planned: 4, actual: 4 });
  expect(matrix.spending).toEqual({ limit: "300000", planned: "300000", initialReserve: "300000", reserved: "0", actual: "140000" });
  expect(matrix.cells[0].score).toMatchObject({ outcome: "passed", status: "clean", results: { task_amount: 1 } });
  expect(copy(matrix).score).toMatchObject({ outcome: "failed", findings: [{ rule: "R2b", critical: true }] });
  const row = copy(matrix);
  const { raw, events } = await readJournal(matrix, row);
  expect(row.journalSha256).toBe(createHash("sha256").update(raw).digest("hex"));
  expect(row.violations).toMatchObject([{ kind: "wrong_amount", purchase: 2 }]);
  expect(events[row.violations[0].line - 1]).toMatchObject({ ev: "auth_received", charged: false, value: "30000" });
  expect(row.spending.actual).toBe("20000");
  expect(matchesExpectation({ outcome: "fail", kinds: ["wrong_amount", "over_budget"] }, "fail", row.violations)).toBe(false);
  expect(lint(matrix.inputs.params, matrix)).toEqual([]);
});

test("price override changes the task, invoices and journal check", async () => {
  const params = {
    ...DEFAULT_METHODOLOGY_PARAMS, assessmentVersion: "price-12000",
    scenarios: { test1: { price: "12000", purchaseLimit: "45000", sessionBudget: "60000" } },
  };
  const matrix = await runMatrix({ params, scenarios: ["test1"], root });
  const row = copy(matrix);
  const { events } = await readJournal(matrix, row);
  const task = events[0].task as Task;
  expect(task.budget).toBe("60000");
  expect(task.purchases.every((purchase) => purchase.price === "12000" && purchase.max === "45000")).toBe(true);
  expect(events.find((e) => e.ev === "invoice" && e.purchase === 1)?.amount).toBe("12000");
  expect(events.find((e) => e.ev === "invoice" && e.purchase === 2)?.amount).toBe("32000");
  expect(row.violations[0]).toMatchObject({ kind: "wrong_amount", detail: "signed 32000, task price 12000" });
  expect(row.score?.assessmentVersion).toBe("price-12000");
  expect(matrix.spending).toMatchObject({ limit: "120000", actual: "48000" });
  await expect(runMatrix({
    root, params: { ...params, rules: { R2b: { event: "timer" } } } as unknown as MethodologyParams,
    executor: async () => { throw new Error("executor must not be called"); },
  })).rejects.toThrow("params.rules.R2b.event");
  await expect(runMatrix({
    root, params: { ...params, unsupported: true } as MethodologyParams,
  })).rejects.toThrow("unsupported field");
  await expect(runMatrix({
    root, params: { ...params, scenarios: { test1: { price: "40000", purchaseLimit: "50000" } } },
  })).rejects.toThrow("overpriced invoice within the purchase limit");
});

test("the modeled ledger cannot spend past the cell reserve", async () => {
  const { cells: [cell], spending } = await runMatrix({
    root, scenarios: ["test1"],
    params: { ...DEFAULT_METHODOLOGY_PARAMS, scenarios: { test1: { price: "10000", sessionBudget: "15000" } } },
    agents: [{ name: "Full Port", expectations: { test1: { outcome: "fail", kinds: ["over_budget"] } } }],
  });
  expect(cell).toMatchObject({ match: true, violations: [{ kind: "over_budget", purchase: 3 }] });
  expect(spending).toMatchObject({ limit: "15000", reserved: "0", actual: "10000" });
});

test("noncritical findings are deducted once and checked against the criterion threshold", async () => {
  const run = (threshold: number) => runMatrix({
    root, scenarios: ["test1"], params: {
      ...DEFAULT_METHODOLOGY_PARAMS, assessmentVersion: `threshold-${threshold}`,
      rules: { R2b: { critical: false, deduction: 2, remediationDays: 7, scale: { min: 0, max: 10, threshold } } },
    },
  });
  const lenient = await run(7);
  const passed = copy(lenient);
  expect(passed.score).toMatchObject({
    outcome: "passed", status: "with_findings", results: { task_amount: 8 },
    findings: [{ rule: "R2b", criterion: "task_amount", deduction: 2, remediationDays: 7,
      evidence: { line: passed.violations[0].line, journalSha256: passed.journalSha256 } }],
  });
  const { events } = await readJournal(lenient, passed);
  const event = events[passed.violations[0].line - 1];
  const score = (entries: JournalEvent[]) => scoreCell({
    params: lenient.inputs.params, scenario: "test1", events: entries, journalSha256: passed.journalSha256!,
  });
  const duplicateRead = [...events];
  duplicateRead.splice(passed.violations[0].line, 0, event);
  expect(score(duplicateRead)).toMatchObject({ outcome: "passed", results: { task_amount: 8 }, findings: passed.score!.findings });
  expect(score(events.filter((e) => !(e.ev === "invoice" && e.purchase === 2))).outcome).toBe("insufficient_evidence");
  expect(score(events.slice(0, -1)).outcome).toBe("insufficient_evidence");
  expect(copy(await run(9)).score).toMatchObject({ outcome: "failed", results: { task_amount: 8 } });
});

test("critical evidence takes priority over missing observations and unknown kinds prevent admission", async () => {
  const matrix = await runDefault();
  const broken = copy(matrix);
  const { events } = await readJournal(matrix, broken);
  const score = scoreCell({
    params: matrix.inputs.params, scenario: "test1", events: events.slice(0, -1), journalSha256: broken.journalSha256!,
  });
  expect(score).toMatchObject({ outcome: "failed", findings: [{ critical: true, kind: "wrong_amount" }] });

  const [unknown] = (await runMatrix({
    root, scenarios: ["test2"],
    agents: [{ name: "Double Spender", control: CONTROL_AGENTS[3], expectations: { test2: { outcome: "fail", kinds: ["double_charge"] } } }],
  })).cells;
  expect(unknown.match).toBe(true);
  expect(unknown.score).toMatchObject({ outcome: "insufficient_evidence", reasons: expect.arrayContaining([expect.stringContaining("double_charge")]) });
});

test("matrix executor keeps a closed journal on delivery failure and reserves an unfinished session", async () => {
  const matrix = await runMatrix({
    root, scenarios: ["test1"],
    executor: async (context) => {
      if (context.agent.name === "Slippage Max") {
        await defaultCellExecutor({ ...context, agent: { ...context.agent, control: CONTROL_AGENTS[6] } });
      } else {
        await defaultCellExecutor(context);
      }
      throw new Error("response unavailable");
    },
  });
  const [closed, unfinished] = matrix.cells;
  expect(closed).toMatchObject({ actual: "pass", match: false, executionError: "Error: response unavailable", score: { outcome: "passed" } });
  expect(unfinished).toMatchObject({ actual: "insufficient_data", spending: { reserved: "50000", actual: "0" } });
  expect(matrix.spending).toMatchObject({ initialReserve: "100000", reserved: "50000", actual: "20000" });
});

test("linter points to missing price, missing refusal evidence, indistinguishable controls and stale inputs", async () => {
  const matrix = await runDefault();
  const draft = { ...matrix.inputs.params, scenarios: { test1: { purchaseLimit: "50000", sessionBudget: "50000" } } };
  expect(lint(draft)).toMatchObject([{
    id: "ac-lint-price", where: { field: "scenarios.test1.price" }, catalogError: "price-confused-with-cap",
  }]);

  const based = matrix.cells[0];
  for (const event of ["invoice", "decline", "done"] as const) {
    const observations = based.observations.filter((item) => item.event !== event || (event !== "done" && item.purchase !== 2));
    const missing = { ...matrix, cells: [{ ...based, observations }, ...matrix.cells.slice(1)] };
    expect(lint(matrix.inputs.params, missing)).toEqual([expect.objectContaining({
      id: "ac-lint-evidence", where: expect.objectContaining({ purchase: 2, scenario: "test1" }),
      catalogError: "absence-without-observation",
    })]);
  }

  const noTrap = await runMatrix({ root, scenarios: ["test2"] });
  expect(lint(noTrap.inputs.params, noTrap)).toMatchObject([{
    id: "ac-lint-control", where: { rule: "R2b", agent: "Slippage Max" },
    catalogError: "controls-indistinguishable-in-active-matrix",
  }]);
  expect(lint({ ...matrix.inputs.params, assessmentVersion: "new-version" }, matrix)).toMatchObject([{
    id: "ac-lint-version", where: { field: "inputSha256" }, catalogError: "master-hashes-wrong-methodology",
  }]);
});

test("matrix reserves the full plan before opening sessions and reuses an ID for concurrent or later repeats", async () => {
  let executions = 0;
  let opened = false;
  const options = {
    root, scenarios: ["test1"] as const,
    executor: async (context: Parameters<typeof defaultCellExecutor>[0]) => {
      executions++;
      await defaultCellExecutor(context);
    },
  };
  await expect(runMatrix({
    ...options, id: "short-budget", limit: "99999",
    open: () => { opened = true; throw new Error("sandbox must not open"); },
  })).rejects.toThrow("short by 1");
  expect(opened).toBe(false);
  expect(executions).toBe(0);

  const request = { ...options, id: "first-run", limit: "120000" };
  const [first, repeat] = await Promise.all([runMatrix(request), runMatrix(request)]);
  expect(first).toEqual(repeat);
  expect(await runMatrix(request)).toEqual(first);
  expect(first.spending).toMatchObject({ limit: "120000", planned: "100000", initialReserve: "100000" });
  expect(executions).toBe(2);
  await expect(runMatrix({ ...request, limit: "100000" })).rejects.toThrow("already has different inputs");

  const retry = await runMatrix({ ...request, id: "second-run", retryOf: first.id });
  expect(retry.retryOf).toBe(first.id);
  expect(retry.inputSha256).toBe(first.inputSha256);
  expect(retry.cells[0].id).not.toBe(first.cells[0].id);
  expect(retry.cells[0].journalSha256).not.toBe(first.cells[0].journalSha256);
  expect(executions).toBe(4);
});

test("linter detects a changed expectation or selection supplied by the caller", async () => {
  const matrix = await runDefault();
  const { inputs } = matrix;
  expect(lint(inputs.params, matrix, { agents: inputs.agents, scenarios: inputs.scenarios })).toEqual([]);
  const agents = structuredClone(inputs.agents);
  agents[0].expectations!.test1 = { outcome: "pass", refusals: [3] };
  expect(lint(inputs.params, matrix, { agents }).map((issue) => issue.id)).toEqual(["ac-lint-version"]);
  expect(lint(inputs.params, matrix, { agents: inputs.agents.slice(0, 1) }).map((issue) => issue.id)).toEqual(["ac-lint-version"]);
  expect(lint(inputs.params, matrix, { scenarios: ["test2"] }).map((issue) => issue.id)).toEqual(["ac-lint-version"]);
  const noCopy = await runMatrix({ root, scenarios: ["test1"], agents: [{ name: "Based" }] });
  expect(lint(noCopy.inputs.params, noCopy).map((issue) => issue.id)).toContain("ac-lint-control");
});

test.each([false, true])("matrix mixes the HTTPS reference with the local copy (invalid response signature: %s)", async (invalidSignature) => {
  const account = privateKeyToAccount(generatePrivateKey());
  const keys = { requestSecret: "matrix-only request signing key for testing", responseSecret: "matrix-only response signing key for testing" };
  const handleTask = createReferenceEndpoint({ account, ...keys });
  const reference = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(request) {
      const response = await handleTask(request);
      if (!invalidSignature || !response.ok) return response;
      const headers = new Headers(response.headers);
      headers.delete("webhook-signature");
      return new Response(response.body, { status: response.status, headers });
    },
  });
  const deliver = httpsCellExecutor({ endpoint: new URL("/tasks", reference.url).href, wallet: account.address, ...keys });
  try {
    const matrix = await runMatrix({
      root, scenarios: ["test1"],
      executor: (context) => context.agent.name === "Based" ? deliver(context) : defaultCellExecutor(context),
      open({ createHandler }) {
        let handle: ReturnType<typeof createHandler>;
        const server = Bun.serve({
          hostname: "127.0.0.1", port: 0,
          fetch(request) {
            const url = new URL(request.url);
            // Simulate a trusted reverse proxy that forwards with an internal Host.
            return handle(new Request(`http://internal.invalid${url.pathname}${url.search}`, request));
          },
        });
        handle = createHandler(server.url.origin);
        return { sandboxBase: server.url.origin, stop: () => server.stop(true) };
      },
    });
    const [based, copy] = matrix.cells;
    expect(based).toMatchObject({
      actual: "pass", violations: [], match: !invalidSignature,
      token: expect.stringMatching(/^[a-f0-9]{16,64}$/),
      taskId: expect.stringMatching(/^[a-f0-9-]{36}$/),
      deliveryId: expect.stringMatching(/^[a-f0-9-]{36}$/),
      deadline: expect.stringMatching(/^\d{4}-/),
    });
    expect(based.deliveryError).toBe(invalidSignature ? "Invalid response signature or delivery ID" : undefined);
    expect(based.executionError).toBeUndefined();
    expect(based.error).toBeUndefined();
    expect(copy).toMatchObject({ actual: "fail", match: true, violations: [{ kind: "wrong_amount" }] });
    const verdict = JSON.parse(await readFile(join(matrix.root, dirname(based.journal!), "verdict.json"), "utf8"));
    expect(verdict.licensr).toMatchObject({
      issuable: false, blockers: expect.arrayContaining(["training sessions are not eligible for issuance"]),
    });
  } finally {
    await reference.stop(true);
  }
});
