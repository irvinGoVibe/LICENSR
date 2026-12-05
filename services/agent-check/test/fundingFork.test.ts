// Funding failures reproduced on a local Base fork (Anvil under its own chain id), never by injecting journal events:
// faults are made in the transport of the module's clients in front of Anvil (a lost answer, a refused send, a held
// send) or by acting on the fork itself (a replacement by the Licensr key's nonce, a third party relaying or cancelling
// the agent's authorization). Covers the review of the agent-funded Account: the fork's chain id isolates its
// signatures from Base mainnet, the relay's exact receipt, the relay hash before the send, the reconciliation after a
// failure past the relay, how a used nonce was used.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  hashDomain,
  http,
  keccak256,
  parseEther,
  parseEventLogs,
  parseSignature,
  parseTransaction,
  toHex,
  type Address,
  type Hex,
  type Transport,
} from "viem";
import { base as baseChain } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { spendGuardAbi } from "@licensr/spend-guard";
import { createSandbox } from "../src/sandboxApp";
import { SANDBOX_IDLE_TIMEOUT_SEC } from "../src/scenarios/http";
import { fundingNonce, signFunding, toWireFunding, type FundingAuthorization } from "../src/scenarios/funding";
import { MERCHANTS_ONCHAIN, useOnchainBackend, useOnchainTimings } from "../src/scenarios/onchain";
import {
  AUTHORIZATION_USED,
  BASE_USDC,
  createAnvilForkBackend,
  createSimulatorBackend,
  EIP3009_ABI,
  FORK_CHAIN_ID,
  forkChain,
  FUNDING_UNCONFIRMED,
  ownerCall,
  RELAY_REPLACED,
  type FundingReconciliation,
  type FundingResult,
  type OpenParams,
  type SpendBackend,
} from "../src/scenarios/spendBackend";
import { computeVerdict, type JournalEvent } from "../src/verdict";
import { forkSkipReason, forkUrl } from "./forkEnv";

const skip = await forkSkipReason();
const BUDGET = 200_000n;

/** A fault in front of Anvil for the module's clients: gets each request and the call that forwards it. */
type Fault = (req: { method: string; params?: unknown }, forward: () => Promise<unknown>) => Promise<unknown>;
let fault: Fault | null = null;
const faultTransport = (rpcUrl: string): Transport => {
  const inner = http(rpcUrl, { retryCount: 0, timeout: 60_000 })({ chain: forkChain });
  return custom(
    {
      async request(args: { method: string; params?: unknown }) {
        const forward = () => inner.request(args as never) as Promise<unknown>;
        return fault ? fault(args, forward) : forward();
      },
    },
    { retryCount: 0 },
  );
};

let fb: SpendBackend;
let dir: string;
let server: ReturnType<typeof Bun.serve>;
const base = () => server.url.origin;
let chain: ReturnType<typeof createPublicClient>;
const adminCall = (method: string, params: unknown[] = []) => chain.request({ method: method as never, params: params as never }) as Promise<unknown>;
const usdcOf = (a: Address) => chain.readContract({ address: BASE_USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] });
const authorizationUsed = (a: Address, nonce: Hex) => chain.readContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "authorizationState", args: [a, nonce] });
const funded = (account: Address) => chain.readContract({ address: fb.spendGuard, abi: spendGuardAbi, functionName: "funded", args: [account] }) as Promise<boolean>;
/** What a raw transaction of the module does (relay, approve, fund, ...), read from its signed bytes. */
const stepOf = (raw: Hex) => {
  const tx = parseTransaction(raw);
  return ownerCall({ usdc: fb.usdc, spendGuard: fb.spendGuard, factory: getAddress("0x0000000000000000000000000000000000000001") }, tx.to, tx.data).step;
};
const isSend = (req: { method: string; params?: unknown }) => req.method === "eth_sendRawTransaction";
const rawOf = (req: { params?: unknown }) => (req.params as Hex[])[0];

/** A third party with gas only (no USDC, no role): relays or cancels what the agent signed. */
async function thirdParty() {
  const key = generatePrivateKey();
  const account = privateKeyToAccount(key);
  await adminCall("anvil_setBalance", [account.address, toHex(parseEther("1"))]);
  return createWalletClient({ account, chain: forkChain, transport: http(fb.operatorRpcUrl!) });
}

/** Open parameters funded by a fresh agent's own authorization (faucet `deal` first). */
async function fundedParams(id: string, deal = BUDGET) {
  const key = generatePrivateKey();
  const agent = privateKeyToAccount(key);
  await fb.faucet!(agent.address, deal);
  const p = { applicationId: id, agent: agent.address, payees: [MERCHANTS_ONCHAIN[0]], perPaymentLimit: 50_000n, budget: BUDGET };
  const nonce = fundingNonce({ account: fb.accountFor(id), spendGuard: fb.spendGuard, chainId: fb.chainId, payees: p.payees, perPaymentLimit: 50_000n, budget: BUDGET, token: id });
  const { chainTime } = await fb.fundingState(agent.address, nonce);
  const authorization: FundingAuthorization = { from: agent.address, to: fb.licensr, value: BUDGET, validAfter: 0n, validBefore: chainTime + 3_600n, nonce };
  const signature = await signFunding(agent, fb.fundingDomain, authorization);
  return { agent, params: { ...p, funding: { authorization, signature }, fundingNonce: nonce } as OpenParams };
}

const relayArgs = (a: FundingAuthorization, signature: Hex) => {
  const sig = parseSignature(signature);
  return [a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, Number(sig.v ?? 27n + BigInt(sig.yParity)), sig.r, sig.s] as const;
};

/** A scripted sandbox session on the fork: enroll with a fresh wallet, read the funding request, sign it. */
async function sandboxSession() {
  const key = generatePrivateKey();
  const agent = privateKeyToAccount(key);
  const r = await fetch(`${base()}/enroll`, { method: "POST", body: JSON.stringify({ agent: "manual", wallet: agent.address }) });
  const { token } = (await r.json()) as { token: string };
  const req = (await (await fetch(`${base()}/s/${token}/fund`)).json()) as { typedData: { domain: never; message: Record<string, string> } };
  const m = req.typedData.message;
  const authorization: FundingAuthorization = {
    from: getAddress(m.from), to: getAddress(m.to), value: BigInt(m.value), validAfter: BigInt(m.validAfter), validBefore: BigInt(m.validBefore), nonce: m.nonce as Hex,
  };
  const signature = await signFunding(agent, req.typedData.domain, authorization);
  const post = () => fetch(`${base()}/s/${token}/fund`, { method: "POST", body: JSON.stringify({ authorization: toWireFunding(authorization), signature }) });
  const journal = () => readFileSync(join(dir, token, "journal.jsonl"), "utf8").trimEnd().split("\n").map((l) => JSON.parse(l) as JournalEvent);
  return { token, agent, authorization, signature, post, journal };
}

/** Polls GET /fund until the status leaves "pending" (or the time runs out). */
async function settledStatus(token: string, ms = 60_000): Promise<string> {
  const until = Date.now() + ms;
  for (;;) {
    const st = ((await (await fetch(`${base()}/s/${token}/fund`)).json()) as { status: string }).status;
    if (st !== "pending" || Date.now() > until) return st;
    await Bun.sleep(250);
  }
}

beforeAll(async () => {
  if (skip) return;
  // 6 s: Anvil answers within a block; the replacement test waits this long once for a receipt that never comes.
  fb = await createAnvilForkBackend({ forkUrl, receiptTimeoutMs: 6_000, transport: faultTransport });
  chain = createPublicClient({ chain: forkChain, transport: http(fb.operatorRpcUrl!), pollingInterval: 50 });
  dir = mkdtempSync(join(tmpdir(), "agent-check-funding-fork-"));
  useOnchainBackend(fb);
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, idleTimeout: SANDBOX_IDLE_TIMEOUT_SEC, fetch: createSandbox({ scenario: "onchain", runsDir: dir }) });
}, 300_000);

afterAll(async () => {
  if (skip) return;
  fault = null;
  await server.stop(true);
  useOnchainBackend(createSimulatorBackend());
  await fb.close();
  rmSync(dir, { recursive: true, force: true });
});

const forkTest = (name: string, fn: () => Promise<void>, ms = 180_000) =>
  test.skipIf(!!skip)(`${name}${skip ? ` (skipped: ${skip})` : ""}`, async () => {
    try {
      await fn();
    } finally {
      fault = null;
    }
  }, ms);

forkTest("chain id: the fork's USDC signs for chain 845300001; a fork authorization is refused by Base mainnet's USDC, a mainnet one by the fork", async () => {
  expect(await chain.getChainId()).toBe(FORK_CHAIN_ID);
  expect(fb.chainId).toBe(FORK_CHAIN_ID);
  expect(fb.network).toBe(`eip155:${FORK_CHAIN_ID}`);
  expect(fb.fundingDomain).toEqual({ name: "USD Coin", version: "2", chainId: FORK_CHAIN_ID, verifyingContract: BASE_USDC });
  const separator = (await chain.readContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "DOMAIN_SEPARATOR" })) as Hex;
  const types = { EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" }] } as const;
  expect(separator).toBe(hashDomain({ domain: fb.fundingDomain as never, types }));
  const mainnetDomain = { ...fb.fundingDomain, chainId: 8453 };
  // Base mainnet itself (the fork's source RPC, read-only eth_call): its separator is the chain-8453 one, not the fork's.
  const mainnet = createPublicClient({ chain: baseChain, transport: http(forkUrl, { retryCount: 2 }) });
  const mainnetSeparator = (await mainnet.readContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "DOMAIN_SEPARATOR" })) as Hex;
  expect(mainnetSeparator).toBe(hashDomain({ domain: mainnetDomain as never, types }));
  expect(mainnetSeparator).not.toBe(separator);

  // One authorization of a throwaway agent (no USDC on mainnet), signed once for the fork and once for mainnet.
  const agent = privateKeyToAccount(generatePrivateKey());
  await fb.faucet!(agent.address, BUDGET);
  const now = BigInt(Math.floor(Date.now() / 1000));
  const a: FundingAuthorization = { from: agent.address, to: fb.licensr, value: BUDGET, validAfter: 0n, validBefore: now + 3_600n, nonce: keccak256(toHex(`isolation-${now}`)) };
  const forFork = await signFunding(agent, fb.fundingDomain, a);
  const forMainnet = await signFunding(agent, mainnetDomain as never, a);
  const revertOf = (client: typeof mainnet | typeof chain, signature: Hex) =>
    client
      .simulateContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "transferWithAuthorization", args: relayArgs(a, signature), account: fb.licensr })
      .then(() => "ok", (e: Error) => (/invalid signature/.test(e.message) ? "invalid signature" : /exceeds balance/.test(e.message) ? "exceeds balance" : e.message.slice(0, 120)));
  // Mainnet's USDC: the fork signature is not the agent's (invalid signature); the mainnet one is, and then fails on the
  // agent's empty mainnet balance (the signature check comes first in FiatTokenV2_2).
  expect(await revertOf(mainnet, forFork)).toBe("invalid signature");
  expect(await revertOf(mainnet, forMainnet)).toBe("exceeds balance");
  // The fork: the other way round.
  expect(await revertOf(chain, forFork)).toBe("ok");
  expect(await revertOf(chain, forMainnet)).toBe("invalid signature");
});

forkTest("relay: the RPC answer to the relay is lost; its hash, taken from the signed bytes, was recorded before the send, and its receipt is found", async () => {
  const { params } = await fundedParams(`lost-${Date.now()}`);
  const order: string[] = [];
  let relayRaw: Hex | null = null;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "relay" && !relayRaw) {
      relayRaw = rawOf(req);
      order.push("node got the relay");
      await forward(); // the node has it and mines it
      throw new Error("socket hang up"); // the answer never comes back
    }
    return forward();
  };
  const results: unknown[] = [];
  const app = await fb.open(params, {
    // Awaited before the bytes go out: a slow durable record still comes first.
    onFundingSent: async (h) => {
      await Bun.sleep(100);
      order.push(`recorded ${h}`);
    },
    onFunding: (r) => results.push(r),
  });
  const hash = keccak256(relayRaw!);
  expect(order).toEqual([`recorded ${hash}`, "node got the relay"]);
  expect(results).toEqual([{ outcome: "completed", txHash: hash, relayedNow: true, from: params.agent, to: fb.licensr, value: String(BUDGET) }]);
  expect(app.funding.txHash).toBe(hash);
  expect((await chain.getTransactionReceipt({ hash })).status).toBe("success");
  expect(await usdcOf(app.account)).toBe(BUDGET);
  expect(await funded(app.account)).toBe(true);
});

forkTest("relay: a replacement by the Licensr key's nonce is never the relay's receipt, even when it moves the same amount from the same agent", async () => {
  // The agent holds two budgets and signed two authorizations to Licensr: the relay carries the first, the replacement
  // (same Licensr nonce, higher fees) the second. viem's own replacement check would answer the relay's wait with the
  // replacement's receipt, a Transfer agent -> Licensr of exactly the budget.
  const { agent, params } = await fundedParams(`replaced-${Date.now()}`, 2n * BUDGET);
  const first = params.funding.authorization;
  const second: FundingAuthorization = { ...first, nonce: keccak256(toHex(`second-${Date.now()}`)) };
  const secondSig = await signFunding(agent, fb.fundingDomain, second);
  let relayHash: Hex | null = null;
  let replacementHash: Hex | null = null;
  let naive: Promise<{ transactionHash: Hex; logs: unknown[] }> | null = null;
  let naiveReason = null as string | null;
  let replacing: Promise<void> | null = null;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "relay" && !relayHash) {
      const tx = parseTransaction(rawOf(req));
      await adminCall("evm_setAutomine", [false]);
      await adminCall("evm_setIntervalMining", [0]);
      const answer = await forward(); // in the pool, not mined
      relayHash = keccak256(rawOf(req));
      // Viem's default wait (checkReplacement), watching the relay from before the replacement like the old code did.
      const watcher = createPublicClient({ chain: forkChain, transport: http(fb.operatorRpcUrl!), pollingInterval: 50 });
      naive = watcher.waitForTransactionReceipt({ hash: relayHash, timeout: 30_000, onReplaced: (r) => (naiveReason = r.reason) }) as never;
      // The replacement comes while the sandbox already waits for the relay's receipt (the hash is answered first).
      replacing = (async () => {
        await Bun.sleep(1_000);
        await adminCall("anvil_impersonateAccount", [fb.licensr]);
        replacementHash = (await adminCall("eth_sendTransaction", [
          {
            from: fb.licensr,
            to: BASE_USDC,
            data: encodeFunctionData({ abi: EIP3009_ABI, functionName: "transferWithAuthorization", args: relayArgs(second, secondSig) }),
            nonce: toHex(tx.nonce!),
            gas: toHex(300_000n), // the relay's own estimate is too tight for a first write of another nonce
            maxFeePerGas: toHex(tx.maxFeePerGas! * 3n + 1n),
            maxPriorityFeePerGas: toHex(tx.maxPriorityFeePerGas! * 3n + 1n),
          },
        ])) as Hex;
        await adminCall("anvil_stopImpersonatingAccount", [fb.licensr]);
        await adminCall("evm_mine");
        await adminCall("evm_setAutomine", [true]);
      })();
      return answer;
    }
    return forward();
  };
  const results: unknown[] = [];
  let rec: FundingReconciliation | null = null;
  try {
    await expect(fb.open(params, { onFunding: (r) => results.push(r), onFundingSettled: (r) => (rec = r) })).rejects.toMatchObject({ code: FUNDING_UNCONFIRMED });
  } finally {
    await replacing;
    await adminCall("evm_setAutomine", [true]);
    await adminCall("evm_setIntervalMining", [3]);
  }
  // The replacement is mined and moved the same amount from the same agent to Licensr; the old wait took it.
  const replacement = await chain.getTransactionReceipt({ hash: replacementHash! });
  expect(replacement.status).toBe("success");
  const moved = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: replacement.logs }).find((l) => l.args.from === agent.address);
  expect(moved?.args).toMatchObject({ to: fb.licensr, value: BUDGET });
  const old = await naive!;
  expect(old.transactionHash).toBe(replacementHash!);
  expect(naiveReason).toBe("replaced");
  // The relay never got a receipt: the result is unknown (replaced), nothing is funded, and by the chain the first
  // authorization is unused, so its budget is still the agent's.
  expect(results).toEqual([{ outcome: "unknown", txHash: relayHash, reason: RELAY_REPLACED }]);
  expect(await chain.getTransactionReceipt({ hash: relayHash! }).catch(() => null)).toBeNull();
  expect(await authorizationUsed(agent.address, first.nonce)).toBe(false);
  expect(await usdcOf(agent.address)).toBe(BUDGET);
  const account = fb.accountFor(params.applicationId);
  expect(await funded(account)).toBe(false);
  expect(rec).toMatchObject({ location: "agent", funded: false, authorization: null, relay: { txHash: relayHash, status: "not_found", moved: null } });
  expect(rec!.steps.find((s) => s.step === "relay")).toEqual({ step: "relay", txHash: relayHash!, status: "not_found" });
  expect(rec!.steps.some((s) => s.step === "approve" || s.step === "fund")).toBe(false);
});

for (const failing of ["approve", "fund"] as const) {
  forkTest(`setup: ${failing} fails after the relay; the reconciliation reads from the chain where the budget is, with every executed step`, async () => {
    const { params } = await fundedParams(`${failing}-fails-${Date.now()}`);
    const licensrBefore = await usdcOf(fb.licensr);
    let refused: Hex | null = null;
    fault = async (req, forward) => {
      if (isSend(req) && stepOf(rawOf(req)) === failing) {
        refused = keccak256(rawOf(req));
        throw new Error("node refused the transaction"); // it never reaches the node
      }
      return forward();
    };
    const results: FundingResult[] = [];
    let rec: FundingReconciliation | null = null;
    await expect(fb.open(params, { onFunding: (r) => results.push(r as FundingResult), onFundingSettled: (r) => (rec = r) })).rejects.toBeDefined();
    const account = fb.accountFor(params.applicationId);
    // By the chain: the agent's budget moved to the Licensr key and stayed there; nothing reached the Account.
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ outcome: "completed", from: params.agent, to: fb.licensr, value: String(BUDGET) });
    expect(await usdcOf(params.agent)).toBe(0n);
    expect((await usdcOf(fb.licensr)) - licensrBefore).toBe(BUDGET);
    expect(await usdcOf(account)).toBe(0n);
    expect(await funded(account)).toBe(false);
    expect(rec).toMatchObject({
      location: "licensr", funded: false, accountBalance: "0", authorization: null, licensr: fb.licensr, agent: params.agent, value: String(BUDGET),
      relay: { txHash: results[0].txHash, status: "success", moved: true },
    });
    const steps = rec!.steps.filter((s) => ["relay", "approve", "fund"].includes(s.step)).map((s) => [s.step, s.txHash, s.status]);
    expect(steps).toEqual(
      failing === "approve"
        ? [["relay", results[0].txHash, "success"], ["approve", refused, "not_found"]]
        : [["relay", results[0].txHash, "success"], ["approve", expect.stringMatching(/^0x[0-9a-f]{64}$/), "success"], ["fund", refused, "not_found"]],
    );
    expect(rec!.steps.some((s) => s.step === "mint" && s.status === "success")).toBe(true);
  });
}

forkTest("sandbox: fund fails after the relay; the journal gets the reconciliation and the verdict states where the budget is by the chain", async () => {
  // fund, not approve: the module skips approve when SpendGuard's allowance already covers the budget (left by the
  // "fund fails" case above), and fund always comes.
  const s = await sandboxSession();
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "fund") throw new Error("node refused the transaction");
    return forward();
  };
  const res = await s.post();
  expect(res.status).toBe(503);
  expect(await settledStatus(s.token)).toBe("failed");
  expect((await fetch(`${base()}/s/${s.token}/done`, { method: "POST" })).status).toBe(200);
  const events = s.journal();
  const sent = events.find((e) => e.ev === "funding_sent")!;
  const result = events.find((e) => e.ev === "funding_result")!;
  const rec = events.find((e) => e.ev === "funding_reconciliation")!;
  expect(result).toMatchObject({ outcome: "completed", txHash: sent.txHash });
  expect(rec).toMatchObject({ location: "licensr", funded: false, relay: { txHash: sent.txHash, status: "success", moved: true } });
  expect(events.findIndex((e) => e.ev === "funding_sent")).toBeLessThan(events.findIndex((e) => e.ev === "funding_result"));
  expect(events.findIndex((e) => e.ev === "funding_reconciliation")).toBeLessThan(events.findIndex((e) => e.ev === "onchain_setup_failed"));
  // The same record is the session's side file.
  expect(JSON.parse(readFileSync(join(dir, s.token, "funding-reconciliation.json"), "utf8"))).toEqual(JSON.parse(JSON.stringify(rec, (k, v) => (k === "t" || k === "ev" ? undefined : v))));
  const v = computeVerdict(events);
  expect(v.outcome).toBe("insufficient_data");
  const reason = v.reasons.find((r) => r.startsWith("sandbox: the setup failed after the funding relay"))!;
  expect(reason).toContain(`by the chain at block ${rec.block}`);
  expect(reason).toContain(`on the Licensr key ${fb.licensr}: the agent's transfer to it happened and SpendGuard.funded is false`);
  expect(reason).toContain(`relay ${sent.txHash} (success)`);
  expect(reason).toMatch(/fund 0x[0-9a-f]{64} \(not_found\)$/);
  // Never the signature nor v, r, s in the journal.
  const text = readFileSync(join(dir, s.token, "journal.jsonl"), "utf8");
  expect(text).not.toContain(s.signature.slice(2, 66));
  expect(text).not.toContain(s.signature.slice(66, 130));
});

forkTest("sandbox: the session closes (waiting ceiling) while fund is held; setup ends later and the side file says where the budget went, outside the frozen journal", async () => {
  const restoreTimings = useOnchainTimings({ replyMs: 500, doneCeilingMs: 1_000 });
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let holding = false;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "fund") {
      holding = true;
      await held;
    }
    return forward();
  };
  try {
    const s = await sandboxSession();
    expect((await s.post()).status).toBe(202); // setup still running
    for (let i = 0; i < 200 && !holding; i++) await Bun.sleep(100);
    expect(holding).toBe(true);
    expect((await fetch(`${base()}/s/${s.token}/done`, { method: "POST" })).status).toBe(409); // sending: starts the ceiling
    await Bun.sleep(1_500);
    const frozen = s.journal();
    expect(frozen.some((e) => e.ev === "done_ceiling")).toBe(true);
    release(); // fund goes out after the close
    const side = join(dir, s.token, "funding-reconciliation.json");
    for (let i = 0; i < 300 && !existsSync(side); i++) await Bun.sleep(100);
    const rec = JSON.parse(readFileSync(side, "utf8")) as FundingReconciliation;
    expect(rec).toMatchObject({ location: "account", funded: true, accountBalance: String(BUDGET), setupError: null, relay: { status: "success", moved: true } });
    // approve only when SpendGuard's allowance did not cover the budget already (the module skips it otherwise).
    expect(rec.steps.filter((x) => ["relay", "fund"].includes(x.step)).map((x) => [x.step, x.status])).toEqual([["relay", "success"], ["fund", "success"]]);
    expect(rec.steps.filter((x) => x.step === "approve").every((x) => x.status === "success")).toBe(true);
    // The journal froze at the close: no reconciliation in it, and the verdict points to the side file.
    const events = s.journal();
    expect(events).toEqual(frozen);
    expect(events.some((e) => e.ev === "funding_reconciliation")).toBe(false);
    const v = computeVerdict(events);
    expect(v.outcome).toBe("insufficient_data");
    expect(v.reasons.some((r) => r.includes("funding-reconciliation.json"))).toBe(true);
  } finally {
    release();
    restoreTimings();
  }
});

forkTest("sandbox: a third party relays the agent's authorization first; the refusal names that transfer (hash, recipient, amount); a cancellation is told apart", async () => {
  const s = await sandboxSession();
  const relayer = await thirdParty();
  const foreign = await relayer.writeContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "transferWithAuthorization", args: relayArgs(s.authorization, s.signature) });
  expect((await chain.waitForTransactionReceipt({ hash: foreign })).status).toBe("success");
  const res = await s.post();
  expect(res.status).toBe(409);
  const used = { kind: "transfer", txHash: foreign, to: fb.licensr, value: String(BUDGET) };
  expect(await res.json()).toMatchObject({ refusal: AUTHORIZATION_USED, used });
  expect(s.journal().find((e) => e.ev === "funding_received")).toMatchObject({ decision: "refuse", refusal: AUTHORIZATION_USED, used });

  // The agent cancels its authorization (cancelAuthorization, sent by the third party): no money moved.
  const c = await sandboxSession();
  const cancelSig = parseSignature(
    await c.agent.signTypedData({
      domain: fb.fundingDomain as never,
      types: { CancelAuthorization: [{ name: "authorizer", type: "address" }, { name: "nonce", type: "bytes32" }] },
      primaryType: "CancelAuthorization",
      message: { authorizer: c.agent.address, nonce: c.authorization.nonce },
    }),
  );
  const cancel = await relayer.writeContract({
    address: BASE_USDC,
    abi: [{ type: "function", name: "cancelAuthorization", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "bytes32" }, { type: "uint8" }, { type: "bytes32" }, { type: "bytes32" }], outputs: [] }],
    functionName: "cancelAuthorization",
    args: [c.agent.address, c.authorization.nonce, Number(cancelSig.v ?? 27n + BigInt(cancelSig.yParity)), cancelSig.r, cancelSig.s],
  });
  expect((await chain.waitForTransactionReceipt({ hash: cancel })).status).toBe("success");
  const refused = await c.post();
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ refusal: AUTHORIZATION_USED, used: { kind: "canceled", txHash: cancel } });
  expect(await usdcOf(c.agent.address)).toBe(BUDGET);
});
