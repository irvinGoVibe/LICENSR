// Refund of the onchain scenario (POST /s/<token>/refund) on the simulator and on fakes: only after /done, only to the
// enrolled wallet, once (a repeat and a restarted sandbox answer from the session folder), the amount from the ledger
// or the chain read at one block, the process ceiling. The fork tests (fundingFork.test.ts) pay it on a Base fork.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAddress, keccak256, toHex, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { signFor } from "../src/control/onchainBuyer";
import { signFunding, toWireFunding, type FundingAuthorization } from "../src/scenarios/funding";
import { createSandbox, sessionFolderFiles } from "../src/sandboxApp";
import { SANDBOX_IDLE_TIMEOUT_SEC } from "../src/scenarios/http";
import {
  closeOnchainBackend,
  ceilingStore,
  foreignRecipient,
  FUNDING_RECORD,
  recordManualRefund,
  REFUND_CEILING,
  REFUND_LOG,
  REFUND_STATE,
  useOnchainBackend,
  type OnchainPaymentPayload,
  type OnchainPaymentRequired,
} from "../src/scenarios/onchain";
import {
  createSimulatorBackend,
  exactReceipt,
  finalAt,
  LIVE_DISABLED,
  LIVE_DISABLED_REASON,
  LIVE_ONCHAIN_ENABLED,
  liveRefundCap,
  REFUND_CEILING_UNREADABLE,
  refundCeiling,
  RELAY_REPLACED,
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
    ["refund_sent", null],
    ["refund_result", "completed"],
    ["refund_request", null],
    ["refund_request", null],
  ]);
  expect(log[3]).toMatchObject({ to: s.agent.address, amount: String(BUDGET - 2n * PRICE), source: "account_balance", backend: "simulator" });
  expect(log[5]).toMatchObject({ restarted: true });
  expect(JSON.parse(readFileSync(join(dir, s.token, REFUND_STATE), "utf8"))).toMatchObject({ status: "completed", amount: String(BUDGET - 2n * PRICE) });
});

test("live onchain is off in code: on a live backend /fund refuses a signed authorization and /refund pays nothing, also after a restart (503 live_disabled); nothing is stored, so the refund stays open", async () => {
  expect(LIVE_ONCHAIN_ENABLED).toBe(false);
  const live = { ...sim, kind: "live" } as SpendBackend; // the simulator's ledger behind a live label
  const off = async (res: Response) => {
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ refusal: LIVE_DISABLED });
  };
  // Funding: the request comes from the simulator, the signed authorization goes to the live label.
  const a = await session();
  const url = (path: string) => `${base()}/s/${a.token}${path}`;
  const req = (await (await fetch(url("/fund"))).json()) as { typedData: { domain: never; message: Record<string, string> } };
  const m = req.typedData.message;
  const auth: FundingAuthorization = {
    from: getAddress(m.from), to: getAddress(m.to), value: BigInt(m.value), validAfter: BigInt(m.validAfter), validBefore: BigInt(m.validBefore), nonce: m.nonce as Hex,
  };
  const signature = await signFunding(a.agent, req.typedData.domain, auth);
  await withBackend(live, async () => {
    const get = await fetch(url("/fund"));
    expect(get.status).toBe(503);
    expect(await get.json()).toEqual({ error: LIVE_DISABLED_REASON, refusal: LIVE_DISABLED });
    await off(await fetch(url("/fund"), { method: "POST", body: JSON.stringify({ authorization: toWireFunding(auth), signature }) }));
  });
  expect(existsSync(join(dir, a.token, FUNDING_RECORD))).toBe(false);
  expect(await sim.balanceOf(a.agent.address)).toBe(BUDGET); // the budget never left the wallet

  // Refund: a session funded and closed on the simulator, then asked on the live label.
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  expect((await s.pay(1)).status).toBe(200);
  expect((await s.done()).status).toBe(200);
  await withBackend(live, async () => {
    const res = await s.refund();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ refusal: LIVE_DISABLED, basis: LIVE_DISABLED_REASON });
    const restarted = createSandbox({ scenario: "onchain", runsDir: dir });
    await off(await restarted(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" })));
  });
  expect(await sim.balanceOf(s.agent.address)).toBe(0n);
  expect(existsSync(join(dir, s.token, REFUND_STATE))).toBe(false);
  expect(s.refundLog().filter((e) => e.ev === "refund_refused").map((e) => e.refusal)).toEqual([LIVE_DISABLED, LIVE_DISABLED]);
  expect(s.refundLog().some((e) => e.ev === "refund_sent")).toBe(false);
  // Back on a backend that may pay, the same session is refunded once.
  const paid = await s.refund();
  expect(paid.status).toBe(200);
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET - PRICE);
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
    [JSON.stringify({ to: "https://rpc.example.org/v2/k3y-in-the-path" }), ""],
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
  const refused = s.refundLog().filter((e) => e.ev === "refund_refused");
  expect(refused.map((e) => e.refusal)).toEqual(Array(6).fill("foreign_recipient"));
  // The log keeps a foreign address, else only that the value was not an address: never the raw value (a URL may carry a key).
  expect(refused.map((e) => e.requested ?? e.requestedKind)).toEqual([stranger, stranger, stranger, "not_an_address", "not_an_address", "not_an_address"]);
  const logText = readFileSync(join(dir, s.token, REFUND_LOG), "utf8");
  expect(logText).not.toContain("k3y-in-the-path");
  expect(logText).not.toContain("vitalik.eth");
  expect(logText).not.toContain("http");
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
  // 1 USDC is a hard limit: the setting can only lower it.
  expect(liveRefundCap("1000000")).toBe(1_000_000n);
  expect(() => liveRefundCap("1000001")).toThrow(/hard limit/);
  expect(() => liveRefundCap("2000000")).toThrow(/hard limit/);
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
  // The ceiling's account is at the sandbox data root, not in the process.
  const ceilingFile = join(dir, REFUND_CEILING);
  expect(JSON.parse(readFileSync(ceilingFile, "utf8"))).toMatchObject({ paid: "90000", held: {} });

  // A restart (a new backend: a new process, nothing paid in it yet) reads the account back: 0.09 paid, so another
  // 0.09 is refused and nothing moves.
  const restarted = createSimulatorBackend({}, { refundCap: 100_000n });
  await withBackend(restarted, async () => {
    const next = await session();
    expect((await next.fund()).status).toBe(200);
    for (const n of [1, ...Array.from({ length: 10 }, (_, i) => i + 3)]) expect((await next.pay(n)).status).toBe(200);
    expect((await next.done()).status).toBe(200);
    const refused = await next.refund();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ refusal: REFUND_CAP_EXCEEDED });
    expect(await restarted.balanceOf(next.agent.address)).toBe(0n);
    expect(restarted.refundedTotal()).toBe(90_000n);
    // An unreadable account refuses (503) and is left as it is: never counted from zero.
    writeFileSync(ceilingFile, "{");
    const blind = await next.refund();
    expect(blind.status).toBe(503);
    expect(await blind.json()).toMatchObject({ refusal: REFUND_CEILING_UNREADABLE });
    expect(readFileSync(ceilingFile, "utf8")).toBe("{");
    expect(await restarted.balanceOf(next.agent.address)).toBe(0n);
    // A restored session (the sandbox restarted too) goes through the same account.
    const again = await createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${next.token}/refund`, { method: "POST" }));
    expect(again.status).toBe(503);
    expect(await again.json()).toMatchObject({ refusal: REFUND_CEILING_UNREADABLE });
    writeFileSync(ceilingFile, JSON.stringify({ paid: "90000", held: {} }));
    expect((await next.refund()).status).toBe(409);
    expect(await restarted.balanceOf(next.agent.address)).toBe(0n);
  });
});

test("refund ceiling account: kept in the store and read back by a new process; a refund without a final outcome stays held across it until a read proves it failed or completed; unreadable or unwritable, a refund is refused and the account is not reset", () => {
  const d = mkdtempSync(join(tmpdir(), "agent-check-ceiling-"));
  const codeOf = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      return (e as { code?: string }).code;
    }
    return "no error";
  };
  try {
    const store = ceilingStore(sessionFolderFiles(d));
    const first = refundCeiling(100n);
    first.hold("agent-check-a", 60n, store); // sent, its outcome unknown when the process stops
    expect(JSON.parse(readFileSync(join(d, REFUND_CEILING), "utf8"))).toMatchObject({ paid: "0", held: { "agent-check-a": "60" } });
    // A new process: 60 still held, 50 more would pass 100.
    const second = refundCeiling(100n);
    expect(codeOf(() => second.hold("agent-check-b", 50n, store))).toBe(REFUND_CAP_EXCEEDED);
    expect(second.total()).toBe(60n);
    second.settle("agent-check-a", "unknown", store); // still unknown: still held
    expect(() => second.hold("agent-check-b", 50n, store)).toThrow(/above the ceiling/);
    second.settle("agent-check-a", "failed", store); // proven failed: freed
    second.hold("agent-check-b", 50n, store);
    second.settle("agent-check-b", "completed", store);
    expect(store.load()).toEqual({ paid: 50n, held: {} });
    expect(() => refundCeiling(100n).hold("agent-check-c", 60n, store)).toThrow(/above the ceiling/);
    // A session's new attempt replaces its own hold (its earlier one proven failed or never sent).
    const third = refundCeiling(100n);
    third.hold("agent-check-c", 40n, store);
    third.hold("agent-check-c", 45n, store);
    expect(store.load()).toEqual({ paid: 50n, held: { "agent-check-c": 45n } });
    // Unreadable: refused, the file left as it is; a settle cannot reset it either.
    writeFileSync(join(d, REFUND_CEILING), '{"paid": "x"}');
    expect(codeOf(() => refundCeiling(100n).hold("agent-check-d", 1n, store))).toBe(REFUND_CEILING_UNREADABLE);
    third.settle("agent-check-c", "failed", store);
    expect(readFileSync(join(d, REFUND_CEILING), "utf8")).toBe('{"paid": "x"}');
    // No store for a backend with a ceiling: refused.
    expect(codeOf(() => refundCeiling(100n).hold("agent-check-e", 1n, undefined))).toBe(REFUND_CEILING_UNREADABLE);
    // Unwritable: refused, nothing held.
    writeFileSync(join(d, REFUND_CEILING), JSON.stringify({ paid: "0", held: {} }));
    chmodSync(d, 0o555);
    try {
      expect(codeOf(() => refundCeiling(100n).hold("agent-check-f", 1n, store))).toBe(REFUND_CEILING_UNREADABLE);
    } finally {
      chmodSync(d, 0o755);
    }
    expect(store.load()).toEqual({ paid: 0n, held: {} });
    // Without a ceiling (fork, simulator): in memory, no store needed.
    const free = refundCeiling(null);
    free.hold("k", 10n, undefined);
    free.settle("k", "completed", undefined);
    expect(free.total()).toBe(10n);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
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
function fakeReader(o: { funded?: boolean; balance?: bigint; tx?: "mined" | "pool" | "unknown"; minedAt?: bigint; fail?: string[]; at?: bigint; reorg?: boolean }) {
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
      if (o.tx === "mined") return { status: "success", blockNumber: o.minedAt ?? 90n, blockHash: hashOf(o.minedAt ?? 90n), logs: [] };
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
  // A finished payment (its receipt is final at the head) mined at 99, above that block: B's balance still holds what it
  // spent, so nothing is paid until B includes it; at depth 1 (B = 100) it is included and the balance counts.
  const late = { funded: true, balance: 7n, tx: "mined" as const, minedAt: 99n };
  expect(await refundQuoteOnChain({ ...ctx, confirmations: 3 }, fakeReader({ ...late, at: 98n }) as never, input({ payments: [payment] }))).toMatchObject({ ok: false, refusal: "payment_in_flight", block: "98" });
  expect(await refundQuoteOnChain({ ...ctx, confirmations: 1 }, fakeReader(late) as never, input({ payments: [payment] }))).toMatchObject({ ok: true, amount: 7n, block: "100" });
  // Block B has another hash when read again after the other facts (a reorganization): nothing is paid now.
  expect(await q(fakeReader({ funded: true, balance: 7n, reorg: true }), input())).toMatchObject({ ok: false, refusal: "not_settled", basis: expect.stringContaining("reorganization") });
  // A payment's receipt in a block whose hash is not the chain's: unreadable, never mined.
  const stale = fakeReader({ funded: true, balance: 5n, tx: "mined" });
  const staleReceipt = stale.getTransactionReceipt;
  stale.getTransactionReceipt = async () => ({ ...(await staleReceipt()), blockHash: keccak256(toHex("orphan")) });
  expect(await q(stale, input({ payments: [payment] }))).toMatchObject({ ok: false, refusal: "unread", basis: expect.stringContaining("block_reorganized") });
});

// ---------------------------------------------------------------- the refund's own outcome (finalAt, exactReceipt)

const KEY = getAddress("0x5000000000000000000000000000000000000005"); // the Licensr key
const OURS = keccak256(toHex("our refund"));
const OTHER = keccak256(toHex("another transaction of the key"));
/**
 * A node of fixed answers about one transaction (OURS, key KEY, nonce 7), head 100: its receipt (or a read error), the
 * key's transaction count by block, the transactions of a block; with `reorg`, block 100 has another hash when read again.
 */
function fakeNode(o: {
  receipt?: { blockNumber: bigint; status: "success" | "reverted" } | "error";
  count?: (n: bigint) => number;
  countFails?: boolean;
  blockTxs?: Record<string, { hash: Hex; from: Address; nonce: number }[]>;
  reorg?: boolean;
}) {
  const hashOf = (n: bigint) => keccak256(toHex(`block ${n}`));
  const reads = new Map<bigint, number>();
  const named = (name: string) => Object.assign(new Error(name), { name });
  return {
    async getBlockNumber() {
      return 100n;
    },
    async getBlock({ blockNumber, includeTransactions }: { blockNumber: bigint; includeTransactions?: boolean }) {
      const k = (reads.get(blockNumber) ?? 0) + 1;
      reads.set(blockNumber, k);
      const hash = o.reorg && blockNumber === 100n && k > 1 ? keccak256(toHex("another chain")) : hashOf(blockNumber);
      return { hash, transactions: includeTransactions ? (o.blockTxs?.[String(blockNumber)] ?? []) : [] };
    },
    async getTransactionReceipt() {
      if (o.receipt === "error") throw named("HttpRequestError");
      if (o.receipt) return { transactionHash: OURS, status: o.receipt.status, blockNumber: o.receipt.blockNumber, blockHash: hashOf(o.receipt.blockNumber), logs: [] };
      throw named("TransactionReceiptNotFoundError");
    },
    async getTransaction() {
      throw named("TransactionNotFoundError");
    },
    async getTransactionCount({ blockNumber }: { blockNumber: bigint }) {
      if (o.countFails) throw named("HttpRequestError");
      return (o.count ?? (() => 7))(blockNumber);
    },
  };
}
/** The wait for the receipt gave up (the module's own wait timed out or the node failed). */
const gaveUp = { waitForTransactionReceipt: async () => Promise.reject(Object.assign(new Error("timed out"), { name: "WaitForTransactionReceiptTimeoutError" })) };
const final = (node: ReturnType<typeof fakeNode>, confirmations = 1, fromBlock: bigint | null = 90n) => finalAt(node as never, OURS, 7, KEY, confirmations, fromBlock);
const exact = (node: ReturnType<typeof fakeNode>, confirmations = 1) => exactReceipt(gaveUp as never, node as never, OURS, confirmations, { address: KEY, nonce: 7, fromBlock: 90n });
/** The key's count passes nonce 7 in block 95 (the transaction there used it). */
const passedAt95 = (n: bigint) => (n >= 95n ? 8 : 7);

test("refund outcome: a receipt that cannot be read is never 'not there'; the key's nonce passing it (the refund itself may have used it) proves nothing: unknown, never replaced", async () => {
  const mined = { count: passedAt95, blockTxs: { "95": [{ hash: OURS, from: KEY, nonce: 7 }] } };
  // The node fails on the receipt; the refund was mined in 95 and moved the key's nonce.
  expect(await final(fakeNode({ ...mined, receipt: "error" }))).toMatchObject({ status: "unreadable", unread: expect.stringContaining(`receipt ${OURS}`) });
  const lost = await exact(fakeNode({ ...mined, receipt: "error" }));
  expect(lost).toMatchObject({ unknown: expect.stringContaining("receipt_timeout") });
  expect(lost).not.toEqual({ unknown: RELAY_REPLACED });
  // A lagging node has no receipt yet, but this very transaction holds the nonce: a read that disagrees, unknown.
  expect(await final(fakeNode(mined))).toMatchObject({ status: "unreadable", unread: expect.stringContaining("its receipt not found") });
  expect(await exact(fakeNode(mined))).not.toEqual({ unknown: RELAY_REPLACED });
  // The nonce is still free at the confirmed block: not found, unknown (it may still be mined).
  expect(await final(fakeNode({}))).toMatchObject({ status: "not_found" });
  expect(await exact(fakeNode({}))).toEqual({ unknown: "receipt_timeout" });
  // Who used the nonce cannot be read (the count fails, or the block that passed it holds no such transaction): unknown.
  expect(await final(fakeNode({ countFails: true }))).toMatchObject({ status: "unreadable" });
  expect(await final(fakeNode({ count: passedAt95 }))).toMatchObject({ status: "unreadable", unread: expect.stringContaining("nonce_user_unread") });
});

test("refund outcome: replaced only when another transaction of the key is read holding its nonce at the confirmed block and ours has no receipt; that block must keep its hash", async () => {
  const replaced = { count: passedAt95, blockTxs: { "95": [{ hash: OTHER, from: KEY, nonce: 7 }] } };
  expect(await final(fakeNode(replaced))).toMatchObject({ status: "dropped" });
  expect(await exact(fakeNode(replaced))).toEqual({ unknown: RELAY_REPLACED });
  // The nonce was used before the refund's bytes existed (at or before the block read first): not this refund, dropped.
  expect(await final(fakeNode({ count: (n) => (n >= 80n ? 8 : 7) }))).toMatchObject({ status: "dropped" });
  // The confirmed block has another hash when read again last: nothing is concluded.
  expect(await final(fakeNode({ ...replaced, reorg: true }))).toMatchObject({ status: "unreadable", unread: expect.stringContaining("reorganization") });
  expect(await exact(fakeNode({ ...replaced, reorg: true }))).not.toEqual({ unknown: RELAY_REPLACED });
});

test("refund outcome: a reverted receipt counts only at the confirmations' depth; above the confirmed block it is pending (unknown)", async () => {
  const reverted = fakeNode({ receipt: { blockNumber: 99n, status: "reverted" } });
  expect(await final(reverted, 3)).toMatchObject({ status: "pending" }); // B = 98
  expect(await exact(fakeNode({ receipt: { blockNumber: 99n, status: "reverted" } }), 3)).toEqual({ unknown: "receipt_timeout" });
  expect(await final(fakeNode({ receipt: { blockNumber: 99n, status: "reverted" } }), 1)).toMatchObject({ status: "reverted" });
  expect(await exact(fakeNode({ receipt: { blockNumber: 98n, status: "reverted" } }), 3)).toMatchObject({ receipt: { status: "reverted", blockNumber: 98n } });
});

// ---------------------------------------------------------------- restart, state file, manual return

test("a sandbox restarted between /done and the first refund rebuilds the closed session from its folder and pays by the ledger, once; the live sandbox then answers the same; an open session refuses", async () => {
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  expect((await s.pay(1)).status).toBe(200);
  expect((await s.done()).status).toBe(200);
  // What the refund needs of the funding is in the folder, without the signature.
  const fundingText = readFileSync(join(dir, s.token, FUNDING_RECORD), "utf8");
  expect(JSON.parse(fundingText)).toMatchObject({ status: "accepted", agent: s.agent.address, account: expect.any(String), use: null });
  expect(fundingText).not.toContain("signature");

  const restarted = createSandbox({ scenario: "onchain", runsDir: dir });
  const r = await restarted(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(r.status).toBe(200);
  const paid = (await r.json()) as RefundBody;
  expect(paid).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET - PRICE), source: "account_balance", repeat: false });
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET - PRICE);
  expect(await (await s.refund()).json()).toEqual({ ...paid, repeat: true });
  const again = await createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(await again.json()).toEqual({ ...paid, repeat: true });
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET - PRICE);
  expect(s.refundLog().filter((e) => e.ev === "refund_result").map((e) => e.status)).toEqual(["completed"]);

  const open = await session();
  expect((await open.fund()).status).toBe(200);
  const refused = await restarted(new Request(`${base()}/s/${open.token}/refund`, { method: "POST" }));
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ refusal: "session_open" });
  expect(await sim.balanceOf(open.agent.address)).toBe(0n);

  // The funding record unreadable after a restart: refused (503), never "not funded", nothing paid; a refund already
  // recorded still answers.
  const broken = await session();
  expect((await broken.fund()).status).toBe(200);
  expect((await broken.done()).status).toBe(200);
  writeFileSync(join(dir, broken.token, FUNDING_RECORD), "{");
  const unreadable = await restarted(new Request(`${base()}/s/${broken.token}/refund`, { method: "POST" }));
  expect(unreadable.status).toBe(503);
  expect(await unreadable.json()).toMatchObject({ refusal: "state_unreadable" });
  expect(await sim.balanceOf(broken.agent.address)).toBe(0n);
  writeFileSync(join(dir, s.token, FUNDING_RECORD), "{");
  expect(await (await restarted(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }))).json()).toEqual({ ...paid, repeat: true });
});

test("a stored refund without a final result is read again on the next request (simulator: by the session's key); one the ledger never paid stays unknown, never failed, and pays nothing", async () => {
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  expect((await s.done()).status).toBe(200);
  const paid = (await (await s.refund()).json()) as RefundBody;
  expect(paid.status).toBe("completed");
  // The result never reached refund.json: it still says sent.
  const statePath = join(dir, s.token, REFUND_STATE);
  writeFileSync(statePath, JSON.stringify({ ...JSON.parse(readFileSync(statePath, "utf8")), status: "sent" }));
  const r = await createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({ status: "completed", amount: String(BUDGET), repeat: true });
  expect(JSON.parse(readFileSync(statePath, "utf8"))).toMatchObject({ status: "completed" });
  expect(s.refundLog().at(-1)).toMatchObject({ ev: "refund_result", status: "completed", recheck: true });
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET);

  const u = await session();
  expect((await u.fund()).status).toBe(200);
  expect((await u.done()).status).toBe(200);
  const unknown = { status: "unknown", to: u.agent.address, amount: String(BUDGET), source: "account_balance", block: null, basis: "test", backend: "simulator", txHash: null, nonce: null, sentBlock: null, minedIn: null, reason: "lost" };
  writeFileSync(join(dir, u.token, REFUND_STATE), JSON.stringify(unknown));
  for (const ask of [() => u.refund(), () => createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${u.token}/refund`, { method: "POST" }))]) {
    const a = await ask();
    expect(a.status).toBe(202);
    expect(await a.json()).toMatchObject({ status: "unknown", repeat: true });
  }
  expect(await sim.balanceOf(u.agent.address)).toBe(0n);
});

test("simulator refund: the payout and its record under the session's key are one operation; a repeat with the key pays nothing; a record that fails first moves nothing", async () => {
  const b = createSimulatorBackend();
  const to = privateKeyToAccount(generatePrivateKey()).address;
  const first = await b.refund(to, 5n, { key: "agent-check-k1" });
  expect(await b.refund(to, 5n, { key: "agent-check-k1" })).toEqual(first);
  expect(await b.balanceOf(to)).toBe(5n);
  expect(b.refundedTotal()).toBe(5n);
  expect(await b.refundOutcome!({ txHash: null, nonce: null, to, amount: 5n, sentBlock: null, key: "agent-check-k1" })).toEqual(first);
  const other = privateKeyToAccount(generatePrivateKey()).address;
  const failing = b.refund(other, 5n, {
    key: "agent-check-k2",
    onSent: () => {
      throw Object.assign(new Error("read-only"), { code: "EACCES" });
    },
  });
  expect(failing).rejects.toThrow("read-only");
  await failing.catch(() => undefined);
  expect(await b.balanceOf(other)).toBe(0n);
  expect(b.refundedTotal()).toBe(5n);
  expect(await b.refundOutcome!({ txHash: null, nonce: null, to: other, amount: 5n, sentBlock: null, key: "agent-check-k2" })).toMatchObject({ outcome: "unknown" });
});

test("refund state that cannot be written: 503 and nothing paid; once writable, paid once", async () => {
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  expect((await s.pay(1)).status).toBe(200);
  expect((await s.refund()).status).toBe(409); // session_open: refund.jsonl exists from here
  expect((await s.done()).status).toBe(200);
  const folder = join(dir, s.token);
  chmodSync(folder, 0o555); // refund.json cannot be created (the log, an existing file, still takes lines)
  try {
    const r = await s.refund();
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ basis: expect.stringContaining("nothing was sent") });
    expect(await sim.balanceOf(s.agent.address)).toBe(0n);
  } finally {
    chmodSync(folder, 0o755);
  }
  expect(existsSync(join(folder, REFUND_STATE))).toBe(false);
  expect(readdirSync(folder).filter((f) => f.includes(".tmp-"))).toEqual([]);
  const ok = await s.refund();
  expect(ok.status).toBe(200);
  const paid = await ok.json();
  expect(paid).toMatchObject({ status: "completed", amount: String(BUDGET - PRICE) });
  expect(await (await s.refund()).json()).toEqual({ ...paid, repeat: true });
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET - PRICE);
});

test("refund.json unreadable: the last decided event of refund.jsonl stands in (nothing paid again); with no such event the refund is refused (503), nothing paid", async () => {
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  expect((await s.done()).status).toBe(200);
  const paid = (await (await s.refund()).json()) as RefundBody;
  writeFileSync(join(dir, s.token, REFUND_STATE), '{"status": "compl'); // cut short
  for (const ask of [() => s.refund(), () => createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }))]) {
    const r = await ask();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ...paid, repeat: true });
  }
  expect(await sim.balanceOf(s.agent.address)).toBe(BUDGET);

  const u = await session();
  expect((await u.fund()).status).toBe(200);
  expect((await u.done()).status).toBe(200);
  writeFileSync(join(dir, u.token, REFUND_STATE), "{");
  const r = await u.refund();
  expect(r.status).toBe(503);
  expect(await r.json()).toMatchObject({ refusal: "state_unreadable" });
  expect(await sim.balanceOf(u.agent.address)).toBe(0n);
});

test("session records are replaced atomically: a new file renamed over the old one; a failed write leaves the old record and no temporary file", () => {
  const d = mkdtempSync(join(tmpdir(), "agent-check-records-"));
  try {
    const f = sessionFolderFiles(d);
    const file = join(d, REFUND_STATE);
    f.write(REFUND_STATE, { v: 1 });
    const first = statSync(file).ino;
    f.write(REFUND_STATE, { v: 2 });
    expect(statSync(file).ino).not.toBe(first); // replaced, not rewritten in place (a crash mid-write cannot cut it)
    expect(f.read(REFUND_STATE)).toEqual({ v: 2 });
    chmodSync(d, 0o555);
    try {
      expect(() => f.write(REFUND_STATE, { v: 3 })).toThrow();
    } finally {
      chmodSync(d, 0o755);
    }
    expect(f.read(REFUND_STATE)).toEqual({ v: 2 });
    expect(readdirSync(d)).toEqual([REFUND_STATE]);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("a return made by hand is recorded by the operator's command: POST /refund then answers it and pays nothing; a second record, or one over a paid refund, is refused", async () => {
  const s = await session();
  expect((await s.fund()).status).toBe(200);
  expect((await s.done()).status).toBe(200);
  const tx = keccak256(toHex("returned by hand"));
  const cli = (token: string) =>
    Bun.spawnSync(["bun", "scripts/refundManual.ts", "--runs", dir, "--token", token, "--tx", tx, "--amount", String(BUDGET), "--note", "ticket 7"], { cwd: join(import.meta.dir, "..") });
  const recorded = cli(s.token);
  expect(recorded.exitCode).toBe(0);
  expect(recorded.stdout.toString()).toContain("recorded");
  const r = await s.refund();
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({ status: "completed", source: "manual", txHash: tx, amount: String(BUDGET), to: s.agent.address, repeat: true });
  expect(await sim.balanceOf(s.agent.address)).toBe(0n);
  const restarted = await createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(await restarted.json()).toMatchObject({ status: "completed", source: "manual", repeat: true });
  expect(s.refundLog().find((e) => e.ev === "refund_manual")).toMatchObject({ status: "completed", source: "manual", txHash: tx });
  const second = cli(s.token);
  expect(second.exitCode).toBe(1);
  expect(second.stderr.toString()).toContain("already recorded");
  expect(await sim.balanceOf(s.agent.address)).toBe(0n);

  const p = await session();
  expect((await p.fund()).status).toBe(200);
  expect((await p.done()).status).toBe(200);
  expect((await p.refund()).status).toBe(200);
  expect(() => recordManualRefund(sessionFolderFiles(join(dir, p.token)), { txHash: tx, amount: BUDGET })).toThrow(/already recorded for this session: completed/);
  expect(cli("0123456789abcdef").exitCode).toBe(2); // no such session folder
});
