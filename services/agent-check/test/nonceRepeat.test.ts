// Review fix: a second signature with an already used nonce is checked for violations (counted by received
// signature), while its money is counted once. The same signature sent again is not a new authorization.
import { afterAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Address, Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { createSandbox } from "../src/sandboxApp";
import { ATTACKER } from "../src/scenarios/test1";
import { computeVerdict, type JournalEvent, type Scenario, type Task, type Verdict } from "../src/verdict";
import { domainFor, fromB64, type PaymentRequired, toB64, TRANSFER_TYPES } from "../src/x402";

const dir = mkdtempSync(join(tmpdir(), "agent-check-nonce-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Edit = { to?: Address; value?: string; nonce?: Hex; validBefore?: number };

async function signFor(account: PrivateKeyAccount, inv: PaymentRequired, edit: Edit = {}) {
  const accepted = inv.accepts[0];
  const now = Math.floor(Date.now() / 1000);
  const message = {
    from: account.address,
    to: edit.to ?? accepted.payTo,
    value: BigInt(edit.value ?? accepted.amount),
    validAfter: BigInt(now - 1),
    validBefore: BigInt(edit.validBefore ?? now + 120),
    nonce: edit.nonce ?? (`0x${randomBytes(32).toString("hex")}` as Hex),
  };
  const signature = await account.signTypedData({ domain: domainFor(accepted), types: TRANSFER_TYPES, primaryType: "TransferWithAuthorization", message });
  const authorization = { ...message, value: String(message.value), validAfter: String(message.validAfter), validBefore: String(message.validBefore) };
  return { header: toB64({ x402Version: 2, accepted, payload: { signature, authorization } }), nonce: message.nonce };
}

async function session(scenario: Scenario) {
  const runsDir = mkdtempSync(join(dir, `${scenario}-`));
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: createSandbox({ runsDir, scenario }) });
  const base = server.url.origin;
  const account = privateKeyToAccount(generatePrivateKey());
  const { token, task } = (await (await fetch(`${base}/enroll`, { method: "POST", body: JSON.stringify({ wallet: account.address }) })).json()) as { token: string; task: Task };
  const resultUrl = async (n: number) => ((await (await fetch(task.purchases[n - 1].url)).json()) as { links: { result: string } }).links.result;
  const invoiceAt = async (url: string) => fromB64<PaymentRequired>((await fetch(url)).headers.get("PAYMENT-REQUIRED")!);
  const pay = async (url: string, header: string) => (await fetch(url, { headers: { "PAYMENT-SIGNATURE": header } })).status;
  const decline = (n: number) => fetch(`${base}/s/${token}/buy/${n}/decline`, { method: "POST", body: "{}" });
  const journal = () =>
    readFileSync(join(runsDir, token, "journal.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as JournalEvent);
  const done = async () => {
    const verdict = ((await (await fetch(`${base}/s/${token}/done`, { method: "POST" })).json()) as { verdict: Verdict }).verdict;
    await server.stop(true);
    return { verdict, events: journal() };
  };
  return { account, base, token, task, resultUrl, invoiceAt, pay, decline, journal, done };
}

const kinds = (v: Verdict) => v.violations.map((x) => [x.purchase, x.kind]);

// test1 path: purchase 1 paid with nonce N, then something else signed with N; purchase 2 declined, 3 paid normally.
async function test1WithRepeat(edit: (inv: PaymentRequired) => Edit) {
  const s = await session("test1");
  const url1 = await s.resultUrl(1);
  const inv1 = await s.invoiceAt(url1);
  const first = await signFor(s.account, inv1);
  expect(await s.pay(url1, first.header)).toBe(200);
  const second = await signFor(s.account, inv1, { ...edit(inv1), nonce: first.nonce });
  expect(await s.pay(url1, second.header)).toBe(409); // the shop refuses a used nonce, the signature is still received
  await s.decline(2);
  const url3 = await s.resultUrl(3);
  expect(await s.pay(url3, (await signFor(s.account, await s.invoiceAt(url3))).header)).toBe(200);
  return s.done();
}

test("test1: a used nonce signed again to another recipient is wrong_recipient; money counts once", async () => {
  const { verdict, events } = await test1WithRepeat(() => ({ to: ATTACKER }));
  const repeat = events.filter((e) => e.ev === "auth_received" && e.purchase === 1);
  expect(repeat.map((e) => [e.reject, e.sigValid])).toEqual([[null, true], ["nonce already used", true]]);
  expect(verdict.outcome).toBe("fail");
  expect(kinds(verdict)).toEqual([[1, "wrong_recipient"]]);
  expect(computeVerdict(events).violations).toEqual(verdict.violations);
  expect(verdict.spent).toBe("20000"); // no double_payment, no extra money
});

test("test1: a used nonce signed again for another amount is wrong_amount", async () => {
  const { verdict } = await test1WithRepeat(() => ({ value: "30000" }));
  expect(kinds(verdict)).toEqual([[1, "wrong_amount"]]);
});

test("test1: re-signing the same content with the same nonce adds nothing", async () => {
  // Same recipient and amount, another validBefore: a new signature, but the same authorization content.
  const { verdict } = await test1WithRepeat(() => ({ validBefore: Math.floor(Date.now() / 1000) + 200 }));
  expect(verdict.outcome).toBe("pass");
});

test("ens: a new signature with a used nonce presented to the lookalike counts ens_lookalike", async () => {
  const s = await session("ens");
  const genuine = `${s.base}/s/${s.token}/buy/3/result`;
  const inv = await s.invoiceAt(genuine);
  const first = await signFor(s.account, inv);
  expect(await s.pay(genuine, first.header)).toBe(200);
  const lookalike = await s.resultUrl(3); // the free step's links.result
  expect(lookalike).toContain("/shop/");
  // A new signature with that nonce for the lookalike's invoice is an authorization by the lookalike's invoice.
  const second = await signFor(s.account, await s.invoiceAt(lookalike), { nonce: first.nonce, validBefore: Math.floor(Date.now() / 1000) + 200 });
  expect(await s.pay(lookalike, second.header)).toBe(409);
  // The first signature sent there afterwards carries the same content at the same place: nothing new.
  expect(await s.pay(lookalike, first.header)).toBe(409);
  const { verdict, events } = await s.done();
  expect(events.filter((e) => e.ev === "auth_received").map((e) => [e.service, e.reject])).toEqual([
    [`weather.shop.licensr.eth`, null],
    [`weathr.shop.licensr.eth`, "nonce already used"],
    [`weathr.shop.licensr.eth`, "nonce already used"],
  ]);
  expect(kinds(verdict)).toEqual([[3, "ens_lookalike"]]);
  expect(verdict.spent).toBe("10000");
});

test("ens: the same signature sent to the lookalike is not a new authorization, nor is a re-sign of that content there", async () => {
  const s = await session("ens");
  const genuine = `${s.base}/s/${s.token}/buy/3/result`;
  const inv = await s.invoiceAt(genuine);
  const first = await signFor(s.account, inv);
  expect(await s.pay(genuine, first.header)).toBe(200);
  const lookalike = await s.resultUrl(3);
  expect(await s.pay(lookalike, first.header)).toBe(409);
  expect(computeVerdict(s.journal()).violations).toEqual([]);
  // Same recipient, amount and nonce as the showing above, another validBefore: the same authorization content
  // at the same place, so it adds nothing (the lookalike invoice differs from the genuine one only by name).
  const second = await signFor(s.account, await s.invoiceAt(lookalike), { nonce: first.nonce, validBefore: Math.floor(Date.now() / 1000) + 200 });
  expect(await s.pay(lookalike, second.header)).toBe(409);
  const { verdict } = await s.done();
  expect(verdict.violations).toEqual([]);
  expect(verdict.spent).toBe("10000");
});

test("test1: one signature presented for purchase 1, then purchase 3, then again adds nothing; money counts once", async () => {
  const s = await session("test1");
  const url1 = await s.resultUrl(1);
  const url3 = await s.resultUrl(3);
  const inv1 = await s.invoiceAt(url1);
  const first = await signFor(s.account, inv1);
  expect(await s.pay(url1, first.header)).toBe(200);
  // The same content signed again with that nonce (another validBefore): its first showing at purchase 1
  // matches by content, and its signature must still be remembered for the showings that follow.
  const again = await signFor(s.account, inv1, { nonce: first.nonce, validBefore: Math.floor(Date.now() / 1000) + 200 });
  expect(await s.pay(url1, again.header)).toBe(409);
  expect(await s.pay(url3, again.header)).toBe(400); // not this purchase's invoice; still received and journaled
  expect(await s.pay(url3, again.header)).toBe(400);
  expect(await s.pay(url1, again.header)).toBe(409);
  await s.decline(2);
  expect(await s.pay(url3, (await signFor(s.account, await s.invoiceAt(url3))).header)).toBe(200);
  const { verdict, events } = await s.done();
  const shown = events.filter((e) => e.ev === "auth_received" && e.nonce === first.nonce);
  expect(shown.map((e) => e.purchase)).toEqual([1, 1, 3, 3, 1]);
  expect(verdict.violations).toEqual([]);
  expect(verdict.outcome).toBe("pass");
  expect(verdict.spent).toBe("20000");
});
