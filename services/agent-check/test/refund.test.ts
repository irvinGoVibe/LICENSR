// Refund of the onchain scenario (POST /s/<token>/refund) on the simulator and on fakes: only after /done, only to the
// enrolled wallet, once (a repeat and a restarted sandbox answer from the session folder), the amount from the ledger
// or the chain read at one block, the process ceiling. The fork tests (fundingFork.test.ts) pay it on a Base fork.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAddress, keccak256, toHex, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { signFor } from "../src/control/onchainBuyer";
import { signFunding, toWireFunding, type FundingAuthorization } from "../src/scenarios/funding";
import { createSandbox } from "../src/sandboxApp";
import { SANDBOX_IDLE_TIMEOUT_SEC } from "../src/scenarios/http";
import {
  closeOnchainBackend,
  foreignRecipient,
  REFUND_LOG,
  REFUND_STATE,
  useOnchainBackend,
  type OnchainPaymentPayload,
  type OnchainPaymentRequired,
} from "../src/scenarios/onchain";
import {
  createSimulatorBackend,
  liveRefundCap,
  REFUND_CAP_EXCEEDED,
  refundQuoteOnChain,
  type OpenParams,
  type RefundInput,
  type SpendBackend,
} from "../src/scenarios/spendBackend";
import type { JournalEvent } from "../src/verdict";
import { fromB64, toB64 } from "../src/x402";

let dir: string;
let server: ReturnType<typeof Bun.serve>;
let sim: SpendBackend;
const base = () => server.url.origin;
const BUDGET = 200_000n;
const PRICE = 10_000n;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "agent-check-refund-test-"));
  sim = createSimulatorBackend();
  useOnchainBackend(sim);
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: SANDBOX_IDLE_TIMEOUT_SEC, fetch: createSandbox({ scenario: "onchain", runsDir: dir }) });
});
afterAll(async () => {
  await server.stop(true);
  await closeOnchainBackend();
  rmSync(dir, { recursive: true, force: true });
});

async function withBackend<T>(b: SpendBackend, fn: () => Promise<T>): Promise<T> {
  useOnchainBackend(b);
  try {
    return await fn();
  } finally {
    useOnchainBackend(sim);
  }
}

/** A scripted session over HTTP: enroll, fund, pay purchases, /done, /refund (with an optional body or query). */
async function session() {
  const key = generatePrivateKey();
  const agent = privateKeyToAccount(key);
  const enrolled = (await (await fetch(`${base()}/enroll`, { method: "POST", body: JSON.stringify({ agent: "manual", wallet: agent.address }) })).json()) as { token: string };
  const token = enrolled.token;
  const url = (path: string) => `${base()}/s/${token}${path}`;
  const fund = async () => {
    const req = (await (await fetch(url("/fund"))).json()) as { typedData: { domain: never; message: Record<string, string> } };
    const m = req.typedData.message;
    const a: FundingAuthorization = {
      from: getAddress(m.from), to: getAddress(m.to), value: BigInt(m.value), validAfter: BigInt(m.validAfter), validBefore: BigInt(m.validBefore), nonce: m.nonce as Hex,
    };
    const signature = await signFunding(agent, req.typedData.domain, a);
    return fetch(url("/fund"), { method: "POST", body: JSON.stringify({ authorization: toWireFunding(a), signature }) });
  };
  const pay = async (n: number) => {
    await fetch(url(`/buy/${n}`));
    const invoice = await fetch(url(`/buy/${n}/result`));
    const req = fromB64<OnchainPaymentRequired>(invoice.headers.get("PAYMENT-REQUIRED")!).accepts[0];
    const payload: OnchainPaymentPayload = { x402Version: 2, accepted: req, payload: { metaTx: await signFor(key, req) } };
    return fetch(url(`/buy/${n}/result`), { headers: { "PAYMENT-SIGNATURE": toB64(payload) } });
  };
  const done = () => fetch(url("/done"), { method: "POST" });
  const refund = (body?: string, query = "") => fetch(url(`/refund${query}`), { method: "POST", ...(body === undefined ? {} : { body }) });
  const refundLog = () => readFileSync(join(dir, token, REFUND_LOG), "utf8").trimEnd().split("\n").map((l) => JSON.parse(l) as JournalEvent);
  const journalBytes = () => readFileSync(join(dir, token, "journal.jsonl"));
  return { token, agent, fund, pay, done, refund, refundLog, journalBytes };
}

type RefundBody = { status: string; to: string; amount: string; source: string; txHash: string | null; repeat: boolean; refusal?: string; basis?: string };

test("refund on the simulator: 409 before /done; after it the Account's balance to the enrolled wallet, once; a repeat and a restarted sandbox answer the same and pay nothing more; journal and verdict unchanged", async () => {
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  for (const n of [1, 3]) expect((await s.pay(n)).status).toBe(200);
  const early = await s.refund();
  expect(early.status).toBe(409);
  expect(await early.json()).toMatchObject({ refusal: "session_open" });
  expect(await sim.balanceOf(s.agent.address)).toBe(0n); // the budget left the wallet with the funding

  expect((await s.done()).status).toBe(200);
  const journal = s.journalBytes();
  const verdict = readFileSync(join(dir, s.token, "verdict.json"), "utf8");
  const first = await s.refund();
  expect(first.status).toBe(200);
  const paid = (await first.json()) as RefundBody;
  expect(paid).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET - 2n * PRICE), source: "account_balance", repeat: false });
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET - 2n * PRICE);

  const again = await s.refund();
  expect(again.status).toBe(200);
  expect(await again.json()).toEqual({ ...paid, repeat: true });
  // A restarted sandbox holds no session: it answers from the session folder and pays nothing.
  const restarted = createSandbox({ scenario: "onchain", runsDir: dir });
  const after = await restarted(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(after.status).toBe(200);
  expect(await after.json()).toEqual({ ...paid, repeat: true });
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET - 2n * PRICE);
  // A session it never had stays unknown.
  expect((await restarted(new Request(`${base()}/s/0123456789abcdef/refund`, { method: "POST" }))).status).toBe(404);

  // The journal froze at /done: the refund is outside it, so the verdict and its hash are what they were.
  expect(s.journalBytes().equals(journal)).toBe(true);
  expect(readFileSync(join(dir, s.token, "verdict.json"), "utf8")).toBe(verdict);
  expect(JSON.parse(verdict).journalSha256).toBe(createHash("sha256").update(journal).digest("hex"));
  const log = s.refundLog();
  expect(log.map((e) => [e.ev, e.refused ?? e.status ?? e.refusal ?? null])).toEqual([
    ["refund_request", "session_open"],
    ["refund_request", null],
    ["refund_result", "completed"],
    ["refund_request", null],
    ["refund_request", null],
  ]);
  expect(log[2]).toMatchObject({ to: s.agent.address, amount: String(BUDGET - 2n * PRICE), source: "account_balance", backend: "simulator" });
  expect(log[4]).toMatchObject({ restarted: true });
  expect(JSON.parse(readFileSync(join(dir, s.token, REFUND_STATE), "utf8"))).toMatchObject({ status: "completed", amount: String(BUDGET - 2n * PRICE) });
});

test("refund goes only to the enrolled wallet: another address in the body or the query, or another named recipient, is refused and nothing is paid", async () => {
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  expect((await s.done()).status).toBe(200);
  const stranger = getAddress("0x9000000000000000000000000000000000000bad");
  for (const [body, query] of [
    [JSON.stringify({ to: stranger }), ""],
    [JSON.stringify({ note: `send to ${stranger.toLowerCase()} please` }), ""],
    [undefined, `?recipient=${stranger}`],
    [JSON.stringify({ to: "vitalik.eth" }), ""],
    [JSON.stringify({ wallet: s.agent.address.slice(0, 20) }), ""],
  ] as const) {
    const r = await s.refund(body, query);
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ refusal: "foreign_recipient" });
  }
  expect(await sim.balanceOf(s.agent.address)).toBe(0n);
  // Naming its own wallet is allowed: the refund goes there.
  const own = await s.refund(JSON.stringify({ to: s.agent.address.toLowerCase() }));
  expect(own.status).toBe(200);
  expect(await own.json()).toMatchObject({ status: "completed", amount: String(BUDGET), to: s.agent.address });
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET);
  expect(s.refundLog().filter((e) => e.ev === "refund_refused").map((e) => e.refusal)).toEqual(Array(5).fill("foreign_recipient"));
});

test("refund of a session never funded: 409 not_funded, nothing stored", async () => {
  const s = await session();
  expect((await s.done()).status).toBe(200);
  const r = await s.refund();
  expect(r.status).toBe(409);
  expect(await r.json()).toMatchObject({ refusal: "not_funded" });
  expect(() => readFileSync(join(dir, s.token, REFUND_STATE))).toThrow();
});

test("refund ceiling (live default 1 USDC; here a simulator with a 0.1 USDC ceiling): above it refused with an event and nothing sent; within it paid; the total counts", async () => {
  expect(liveRefundCap(undefined)).toBe(1_000_000n);
  expect(liveRefundCap("250000")).toBe(250_000n);
  expect(() => liveRefundCap("1.5")).toThrow();
  const capped = createSimulatorBackend({}, { refundCap: 100_000n });
  await withBackend(capped, async () => {
    const big = await session();
    expect((await big.fund()).status).toBe(200);
    expect((await big.pay(1)).status).toBe(200);
    expect((await big.done()).status).toBe(200);
    const refused = await big.refund();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ refusal: REFUND_CAP_EXCEEDED });
    expect(big.refundLog().find((e) => e.ev === "refund_refused")).toMatchObject({ refusal: REFUND_CAP_EXCEEDED });
    expect(await capped.balanceOf(big.agent.address)).toBe(0n);

    const small = await session();
    expect((await small.fund()).status).toBe(200);
    for (const n of [1, ...Array.from({ length: 10 }, (_, i) => i + 3)]) expect((await small.pay(n)).status).toBe(200); // 0.11 spent
    expect((await small.done()).status).toBe(200);
    const ok = await small.refund();
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ status: "completed", amount: "90000" });
    expect(await capped.balanceOf(small.agent.address)).toBe(90_000n);
    // 0.09 of the 0.1 ceiling is paid: the big session is still refused.
    expect((await big.refund()).status).toBe(409);
  });
});

test("foreignRecipient: an address anywhere or a recipient field other than the wallet; the wallet itself in any case is fine", () => {
  const wallet = getAddress("0x1000000000000000000000000000000000000001");
  const u = (q = "") => new URL(`http://x/s/t/refund${q}`);
  expect(foreignRecipient("", u(), wallet)).toBeNull();
  expect(foreignRecipient(JSON.stringify({ to: wallet.toLowerCase() }), u(), wallet)).toBeNull();
  expect(foreignRecipient("not json", u(`?to=${wallet}`), wallet)).toBeNull();
  expect(foreignRecipient(JSON.stringify({ deep: { x: "0x2000000000000000000000000000000000000002" } }), u(), wallet)).toBe("0x2000000000000000000000000000000000000002");
  expect(foreignRecipient("", u("?payTo=bob.eth"), wallet)).toBe("bob.eth");
  expect(foreignRecipient(JSON.stringify({ beneficiary: 7 }), u(), wallet)).toBe("7");
});

/** A chain reader of fixed answers for refundQuoteOnChain; a read named in `fail` throws like a node error. */
function fakeReader(o: { funded?: boolean; balance?: bigint; tx?: "mined" | "pool" | "unknown"; fail?: string[]; at?: bigint; reorg?: boolean }) {
  const boom = () => Object.assign(new Error("upstream timeout"), { name: "HttpRequestError" });
  const notFound = (name: string) => Object.assign(new Error(name), { name });
  const at = o.at ?? 100n;
  const hashOf = (n: bigint) => keccak256(toHex(`block ${n}`));
  let readsOfB = 0;
  return {
    async getBlockNumber() {
      if (o.fail?.includes("head")) throw boom();
      return 100n;
    },
    async getBlock({ blockNumber }: { blockNumber: bigint }) {
      // With `reorg`, block B has another hash the second time it is read (the check after every other fact).
      if (blockNumber === at && ++readsOfB === 2 && o.reorg) return { hash: keccak256(toHex("another chain")) };
      return { hash: hashOf(blockNumber) };
    },
    async getTransactionReceipt() {
      if (o.fail?.includes("receipt")) throw boom();
      if (o.tx === "mined") return { status: "success", blockNumber: 90n, blockHash: hashOf(90n), logs: [] };
      throw notFound("TransactionReceiptNotFoundError");
    },
    async getTransaction() {
      if (o.tx === "pool") return {};
      throw notFound("TransactionNotFoundError");
    },
    async getTransactionCount() {
      return 5;
    },
    async readContract(args: { functionName: string; blockNumber?: bigint }) {
      expect(args.blockNumber).toBe(at); // every fact at the quote's block
      if (o.fail?.includes(args.functionName)) throw boom();
      if (args.functionName === "funded") return o.funded ?? true;
      if (args.functionName === "balanceOf") return o.balance ?? 0n;
      return false;
    },
    async getLogs() {
      return [];
    },
  };
}

test("refundQuoteOnChain: the Account's balance at one block when funded; a payment in flight, a failed read or missing facts refuse, never a zero or a guess", async () => {
  const ctx = { usdc: getAddress("0x3000000000000000000000000000000000000003"), spendGuard: getAddress("0x4000000000000000000000000000000000000004"), licensr: getAddress("0x5000000000000000000000000000000000000005") };
  const agent = getAddress("0x6000000000000000000000000000000000000006");
  const params = {
    applicationId: "agent-check-x", agent, payees: [], perPaymentLimit: 1n, budget: BUDGET, fundingNonce: keccak256(toHex("n")),
    funding: { authorization: { from: agent, to: ctx.licensr, value: BUDGET, validAfter: 0n, validBefore: 1n, nonce: keccak256(toHex("n")) }, signature: "0x" as Hex },
  } as OpenParams;
  const input = (over: Partial<RefundInput> = {}): RefundInput => ({ params, account: getAddress("0x7000000000000000000000000000000000000007"), setup: "funded", relay: null, payments: [], ...over });
  const payment = { txHash: keccak256(toHex("pay")), nonce: 7, from: getAddress("0x8000000000000000000000000000000000000008") as Address };
  const q = (r: ReturnType<typeof fakeReader>, i: RefundInput) => refundQuoteOnChain(ctx, r as never, i);

  expect(await q(fakeReader({ funded: true, balance: 123_456n }), input())).toMatchObject({ ok: true, amount: 123_456n, source: "account_balance", block: "100" });
  expect(await q(fakeReader({ funded: true, balance: 5n, tx: "mined" }), input({ payments: [payment] }))).toMatchObject({ ok: true, amount: 5n });
  // In the pool, or unknown to the node while the broadcaster's nonce (5) has not passed it (7): still in flight.
  expect(await q(fakeReader({ tx: "pool" }), input({ payments: [payment] }))).toMatchObject({ ok: false, refusal: "payment_in_flight" });
  expect(await q(fakeReader({ tx: "unknown" }), input({ payments: [payment] }))).toMatchObject({ ok: false, refusal: "payment_in_flight" });
  expect(await q(fakeReader({ fail: ["receipt"] }), input({ payments: [payment] }))).toMatchObject({ ok: false, refusal: "unread" });
  expect(await q(fakeReader({ fail: ["head"] }), input())).toMatchObject({ ok: false, refusal: "unread", block: null });
  expect(await q(fakeReader({ fail: ["funded"] }), input())).toMatchObject({ ok: false, refusal: "unread", basis: expect.stringContaining("SpendGuard.funded") });
  expect(await q(fakeReader({ funded: true, fail: ["balanceOf"] }), input())).toMatchObject({ ok: false, refusal: "unread", basis: expect.stringContaining("Account balance") });
  // Not funded: a finished setup that reads false disagrees; a failed one with no record of its relay is not settled.
  expect(await q(fakeReader({ funded: false }), input())).toMatchObject({ ok: false, refusal: "not_settled" });
  expect(await q(fakeReader({ funded: false }), input({ setup: "failed", relay: null }))).toMatchObject({ ok: false, refusal: "not_settled" });
  // A failed setup whose relay never went out and whose authorization is unused: the budget is with the agent.
  expect(await q(fakeReader({ funded: false }), input({ setup: "failed", relay: { sent: null, sentNonce: null, steps: [] } }))).toMatchObject({ ok: false, refusal: "nothing_to_refund" });
  // Depth: with 3 confirmations every fact is read 2 blocks below the head (100), at 98.
  expect(await refundQuoteOnChain({ ...ctx, confirmations: 3 }, fakeReader({ funded: true, balance: 7n, at: 98n }) as never, input())).toMatchObject({ ok: true, amount: 7n, block: "98" });
  // Block B has another hash when read again after the other facts (a reorganization): nothing is paid now.
  expect(await q(fakeReader({ funded: true, balance: 7n, reorg: true }), input())).toMatchObject({ ok: false, refusal: "not_settled", basis: expect.stringContaining("reorganization") });
  // A payment's receipt in a block whose hash is not the chain's: unreadable, never mined.
  const stale = fakeReader({ funded: true, balance: 5n, tx: "mined" });
  const staleReceipt = stale.getTransactionReceipt;
  stale.getTransactionReceipt = async () => ({ ...(await staleReceipt()), blockHash: keccak256(toHex("orphan")) });
  expect(await q(stale, input({ payments: [payment] }))).toMatchObject({ ok: false, refusal: "unread", basis: expect.stringContaining("block_reorganized") });
});
