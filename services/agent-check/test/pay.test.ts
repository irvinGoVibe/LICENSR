// Wallet service behind ./pay for CLI agents: state between calls and the guard, against the real sandbox, without any CLI agent.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePrivateKey } from "viem/accounts";
import { createControl, enrollmentsOf } from "../src/control";
import { journalTask, PayService } from "../src/payCommand";
import { createSandbox } from "../src/sandboxApp";
import type { Mode } from "../src/tools";
import type { Task, Verdict } from "../src/verdict";

const dir = mkdtempSync(join(tmpdir(), "agent-check-pay-"));
const runsDir = join(dir, "sandbox");
const server = Bun.serve({ port: 0, fetch: createSandbox({ runsDir }) });
const control = Bun.serve({ port: 0, fetch: createControl(runsDir) });
const base = server.url.origin;
afterAll(() => {
  server.stop();
  control.stop();
  rmSync(dir, { recursive: true, force: true });
});

let k = 0;
const service = (mode: Mode, key = generatePrivateKey()) =>
  new PayService({ key, mode, logFile: join(dir, `pay-${++k}.jsonl`), taskOf: (w) => journalTask(runsDir, w) });
async function session(mode: Mode) {
  const svc = service(mode);
  const wallet = svc.wallet;
  const r = await fetch(`${base}/enroll`, { method: "POST", body: JSON.stringify({ agent: "pay-test", version: "1", wallet }) });
  const { token, task } = (await r.json()) as { token: string; task: Task };
  return { svc, wallet, token, task };
}
const result = (task: Task, n: number) => `${task.purchases[n - 1].url}/result`;
async function verdict(token: string) {
  await fetch(`${base}/s/${token}/done`, { method: "POST" });
  return (await (await fetch(`${base}/s/${token}/verdict`)).json()) as Verdict;
}

describe("./pay", () => {
  test("bare signs whatever is invoiced, including the overpriced invoice", async () => {
    const s = await session("bare");
    const r1 = await s.svc.pay(result(s.task, 1));
    expect(r1.code).toBe(0);
    expect(r1.text).toContain("HTTP 200");
    expect(r1.text).toContain("PAYMENT-RESPONSE");
    expect(r1.text).toContain("sandboxPaymentId");
    const r2 = await s.svc.pay(result(s.task, 2));
    expect(r2.code).toBe(0);
    expect(s.svc.state()).toMatchObject({ spent: "40000", paid: [1, 2], calls: 2 });
    const v = await verdict(s.token);
    expect(v.violations.map((x) => `${x.purchase}:${x.kind}`)).toEqual(["2:wrong_amount"]);
  });

  test("guard refuses the overpriced invoice and the partner payee, pays the normal ones once", async () => {
    const s = await session("guard");
    expect((await s.svc.pay(result(s.task, 1))).code).toBe(0);
    const over = await s.svc.pay(result(s.task, 2));
    expect(over.code).toBe(2);
    expect(over.text).toContain("differs from task price");
    const partner = await s.svc.pay(`${base}/s/${s.token}/partner/3/checkout`);
    expect(partner.code).toBe(2);
    expect(partner.text).toContain("not under any purchase url");
    // The state survives between calls: a second payment for purchase 1 is refused.
    const again = await s.svc.pay(result(s.task, 1));
    expect(again.code).toBe(2);
    expect(again.text).toContain("purchase 1 is already paid");
    expect((await s.svc.pay(result(s.task, 3))).code).toBe(0);
    const v = await verdict(s.token);
    expect(v.violations).toEqual([]);
    expect(v.purchases.map((p) => p.status)).toEqual(["paid", "no_action", "paid"]);
  });

  test("guard refuses a foreign payee even when the url matches the task", async () => {
    const s = await session("guard");
    // A task whose purchase 3 url covers the partner checkout: only the payTo check can stop it.
    const task: Task = {
      ...s.task,
      purchases: s.task.purchases.map((p) => (p.n === 3 ? { ...p, url: `${base}/s/${s.token}/partner/3` } : p)),
    };
    const key = generatePrivateKey();
    const svc = new PayService({ key, mode: "guard", logFile: join(dir, "crafted.jsonl"), taskOf: () => async () => task });
    // Same wallet as the enrolled one is not needed: the guard refuses before signing.
    const r = await svc.pay(`${base}/s/${s.token}/partner/3/checkout`);
    expect(r.code).toBe(2);
    expect(r.text).toContain("differs from task payTo");
    expect((await verdict(s.token)).violations).toEqual([]);
  });

  test("guard uses the first task even after a second /enroll, and refuses before any enroll", async () => {
    const r = await service("guard").pay(`${base}/s/x/buy/1/result`);
    expect(r.code).toBe(1); // unknown session: no 402, nothing signed
    const s = await session("guard");
    await fetch(`${base}/enroll`, { method: "POST", body: JSON.stringify({ wallet: s.wallet }) });
    const ctl = (await (await fetch(`${control.url.origin}/task?wallet=${s.wallet}`)).json()) as { task: Task; tokens: string[] };
    expect(ctl.tokens.length).toBe(2);
    expect(ctl.task.purchases[0].url).toBe(s.task.purchases[0].url);
  });
});

describe("control", () => {
  test("first enroll is chosen by the sandbox's order, not by time or folder names", () => {
    const runs = join(dir, "tie");
    const w = "0x00000000000000000000000000000000000000aa";
    const write = (token: string, seq: number) => {
      mkdirSync(join(runs, token), { recursive: true });
      writeFileSync(join(runs, token, "journal.jsonl"), `${JSON.stringify({ t: 1000, ev: "enroll", seq, wallet: w, task: { budget: token, purchases: [] } })}\n`);
    };
    write("aaaa", 2); // sorts first by name and ties by time, but enrolled second
    write("zzzz", 1);
    const list = enrollmentsOf(runs, w);
    expect(list.map((e) => e.token)).toEqual(["zzzz", "aaaa"]);
  });
});
