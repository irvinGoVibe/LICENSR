// Funding failures reproduced on a local Base fork (Anvil under its own chain id), never by injecting journal events:
// faults are made in the transport of the module's clients in front of Anvil (a lost answer, a refused send, a held
// send) or by acting on the fork itself (a replacement by the Licensr key's nonce, a third party relaying or cancelling
// the agent's authorization). Covers the review of the agent-funded Account: the fork's chain id isolates its
// signatures from Base mainnet, the relay's exact receipt, the relay hash before the send, the reconciliation after a
// failure past the relay, how a used nonce was used.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BaseError,
  ContractFunctionRevertedError,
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
  parseGwei,
  parseSignature,
  parseTransaction,
  toFunctionSelector,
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
import { FUNDING_RECORD, MERCHANTS_ONCHAIN, REFUND_LOG, REFUND_STATE, useOnchainBackend, useOnchainTimings, type OnchainPaymentPayload, type OnchainPaymentRequired } from "../src/scenarios/onchain";
import { signFor } from "../src/control/onchainBuyer";
import { fromB64, toB64 } from "../src/x402";
import {
  AUTHORIZATION_USED,
  BASE_USDC,
  createAnvilForkBackend,
  createSimulatorBackend,
  EIP3009_ABI,
  errorCode,
  FORK_CHAIN_ID,
  forkChain,
  FUNDING_RELAY_FAILED,
  FUNDING_UNCONFIRMED,
  ownerCall,
  reconcileFunding,
  refundQuoteOnChain,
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
/** Reads Anvil through the fault (as the backend does): for a reconciliation read again under a failing node. */
let faulty: ReturnType<typeof createPublicClient>;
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
/** The calldata of an eth_call request. */
const callData = (req: { params?: unknown }) => {
  const c = (req.params as { data?: string; input?: string }[] | undefined)?.[0];
  return String(c?.data ?? c?.input ?? "");
};
// Anvil runs mixed mining (a block per transaction and every 3 s). Over RPC the modes are exclusive: interval mining
// 0 stops it, automine true mines each transaction at once (interval mining would replace that, so it stays off).
const miningOff = async () => {
  await adminCall("evm_setAutomine", [false]);
  await adminCall("evm_setIntervalMining", [0]);
};
const miningOn = () => adminCall("evm_setAutomine", [true]);

/** The Licensr key sends one transaction of its own (impersonated): its nonce passes every unmined one of the key below it. Returns its block. */
async function advanceLicensrNonce(): Promise<bigint> {
  await adminCall("anvil_impersonateAccount", [fb.licensr]);
  const hash = (await adminCall("eth_sendTransaction", [{ from: fb.licensr, to: fb.licensr, value: "0x0" }])) as Hex;
  await adminCall("anvil_stopImpersonatingAccount", [fb.licensr]);
  const receipt = await chain.waitForTransactionReceipt({ hash });
  expect(receipt.status).toBe("success");
  return receipt.blockNumber;
}

/** The reconciliation read again now, from what an earlier one recorded (the same function the backend runs). */
const reconcileAgain = (params: OpenParams, rec: FundingReconciliation, reader: unknown = chain, confirmations = 1) =>
  reconcileFunding(
    { usdc: fb.usdc, spendGuard: fb.spendGuard, licensr: fb.licensr, confirmations },
    reader as never,
    params,
    rec.account,
    { sent: rec.relay?.txHash ?? null, sentNonce: rec.relay?.nonce ?? null, steps: rec.steps.map((x) => ({ step: x.step as never, txHash: x.txHash, nonce: x.nonce, from: x.from })) },
    null,
    params.fundingFromBlock,
  );

const MULTICALL3 = getAddress("0xcA11bde05977b3631167028862bE2a173976CA11");
const MULTICALL3_ABI = [
  {
    type: "function",
    name: "aggregate3",
    stateMutability: "payable",
    inputs: [{ name: "calls", type: "tuple[]", components: [{ name: "target", type: "address" }, { name: "allowFailure", type: "bool" }, { name: "callData", type: "bytes" }] }],
    outputs: [{ name: "returnData", type: "tuple[]", components: [{ name: "success", type: "bool" }, { name: "returnData", type: "bytes" }] }],
  },
] as const;

/**
 * A viem error without its text: one of the known revert reasons by name, else only the error code. The reason of an
 * RPC error without revert data can be the provider's message, and that can carry its URL (a key in the path).
 */
function revertReason(e: unknown): string {
  const reverted = e instanceof BaseError ? (e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null) : null;
  const reason = reverted?.reason ?? "";
  if (/invalid signature/.test(reason)) return "invalid signature";
  if (/exceeds balance/.test(reason)) return "exceeds balance";
  return reverted ? `reverted, unknown reason (${errorCode(e)})` : `not a revert (${errorCode(e)})`;
}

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
  const { chainTime, block } = await fb.fundingState(agent.address, nonce);
  const authorization: FundingAuthorization = { from: agent.address, to: fb.licensr, value: BUDGET, validAfter: 0n, validBefore: chainTime + 3_600n, nonce };
  const signature = await signFunding(agent, fb.fundingDomain, authorization);
  // The block of the first read of this nonce, as a session passes it: a search for the nonce's use starts there.
  return { agent, params: { ...p, funding: { authorization, signature }, fundingNonce: nonce, fundingFromBlock: block } as OpenParams };
}

const relayArgs = (a: FundingAuthorization, signature: Hex) => {
  const sig = parseSignature(signature);
  return [a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, Number(sig.v ?? 27n + BigInt(sig.yParity)), sig.r, sig.s] as const;
};

type Race = { ours: Hex | null; theirs: Hex | null };
/**
 * Our relay waits in the pool; a third party sends the same authorization with a higher tip; one block holds both,
 * theirs first (Anvil orders by fee), so ours reverts on the used nonce.
 */
function raceRelay(a: FundingAuthorization, signature: Hex, relayer: Awaited<ReturnType<typeof thirdParty>>, seen: Race): Fault {
  return async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "relay" && !seen.ours) {
      const tx = parseTransaction(rawOf(req));
      await miningOff();
      const answer = await forward();
      seen.ours = keccak256(rawOf(req));
      seen.theirs = await relayer.writeContract({
        address: BASE_USDC,
        abi: EIP3009_ABI,
        functionName: "transferWithAuthorization",
        args: relayArgs(a, signature),
        gas: 300_000n,
        maxFeePerGas: tx.maxFeePerGas! * 10n + parseGwei("2"),
        maxPriorityFeePerGas: tx.maxPriorityFeePerGas! * 10n + parseGwei("1"),
      });
      await adminCall("evm_mine");
      await miningOn();
      return answer;
    }
    return forward();
  };
}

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
  return { token, key, agent, authorization, signature, post, journal };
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
  faulty = createPublicClient({ chain: forkChain, transport: faultTransport(fb.operatorRpcUrl!), pollingInterval: 50 });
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
  // A failed read is reported by its error code only: viem's message carries the RPC URL (a provider key in its path).
  const mainnetSeparator = (await mainnet.readContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "DOMAIN_SEPARATOR" }).catch((e: unknown) => {
    throw new Error(`Base mainnet DOMAIN_SEPARATOR unreadable (${errorCode(e)})`);
  })) as Hex;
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
      .then(() => "ok", revertReason);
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
      await miningOff();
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
        await miningOn();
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
    await miningOn();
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
  // authorization is unused and the relay can never be mined (the Licensr key's nonce passed it): the budget is the agent's.
  expect(results).toEqual([{ outcome: "unknown", txHash: relayHash, reason: RELAY_REPLACED }]);
  expect(await chain.getTransactionReceipt({ hash: relayHash! }).catch(() => null)).toBeNull();
  expect(await authorizationUsed(agent.address, first.nonce)).toBe(false);
  expect(await usdcOf(agent.address)).toBe(BUDGET);
  const account = fb.accountFor(params.applicationId);
  expect(await funded(account)).toBe(false);
  expect(rec).toMatchObject({ location: "agent", manualReturn: false, funded: false, authorization: { kind: "unused" }, unread: [], relay: { txHash: relayHash, status: "dropped", moved: null } });
  expect(rec!.steps.find((s) => s.step === "relay")).toMatchObject({ step: "relay", txHash: relayHash!, status: "dropped", from: fb.licensr });
  expect(rec!.steps.some((s) => s.step === "approve" || s.step === "fund")).toBe(false);
});

for (const failing of ["approve", "fund"] as const) {
  forkTest(`setup: ${failing} is refused by the node after the relay; while its nonce is free it may still go out (in_flight, no manual return); once the Licensr key's nonce passes it, the budget is on the Licensr key to return`, async () => {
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
    // The refused transaction is unknown to the node, but its nonce is still free: it could still be sent and mined.
    expect(rec).toMatchObject({
      location: "in_flight", manualReturn: false, funded: false, accountBalance: "0", authorization: null, unread: [], licensr: fb.licensr, agent: params.agent, value: String(BUDGET),
      relay: { txHash: results[0].txHash, status: "success", moved: true },
    });
    const steps = rec!.steps.filter((s) => ["relay", "approve", "fund"].includes(s.step)).map((s) => [s.step, s.txHash, s.status]);
    expect(steps).toEqual(
      failing === "approve"
        ? [["relay", results[0].txHash, "success"], ["approve", refused, "not_found"]]
        : [["relay", results[0].txHash, "success"], ["approve", expect.stringMatching(/^0x[0-9a-f]{64}$/), "success"], ["fund", refused, "not_found"]],
    );
    expect(rec!.steps.some((s) => s.step === "mint" && s.status === "success")).toBe(true);
    // A failed read of that transaction or of the key's nonce is unread, never "not found": the location is unknown.
    for (const failingRead of ["eth_getTransactionByHash", "eth_getTransactionCount"]) {
      fault = async (req, forward) => {
        if (req.method === failingRead) throw new Error("upstream timeout");
        return forward();
      };
      const r = await reconcileAgain(params, rec!, faulty);
      fault = null;
      expect(r).toMatchObject({ location: "unknown", manualReturn: false });
      expect(r.steps.find((s) => s.txHash === refused)?.status).toBe("unreadable");
      expect(r.unread.length).toBeGreaterThan(0);
    }
    // The Licensr key sends another transaction with that nonce: the refused one can never be mined, so now (and only
    // now) the record says the budget is on the Licensr key, to go back through POST /refund.
    const advanced = await advanceLicensrNonce();
    const final = await reconcileAgain(params, rec!);
    expect(final).toMatchObject({ location: "licensr", manualReturn: true, funded: false, accountBalance: "0", unread: [], confirmations: 1 });
    expect(final.steps.find((s) => s.txHash === refused)?.status).toBe("dropped");
    // Depth: the conclusion stands on the block `confirmations` deep below the head, with its hash. Mining frozen, so the
    // head stays put: one block short of the nonce's advance the refused transaction is still not found (in flight, no
    // manual return); at the advance's own block it is dropped and the hash of that block is recorded.
    await miningOff();
    try {
      const head = await chain.getBlockNumber();
      const shallow = await reconcileAgain(params, rec!, chain, Number(head - advanced) + 2);
      expect(shallow).toMatchObject({ location: "in_flight", manualReturn: false, block: String(advanced - 1n), unread: [] });
      expect(shallow.steps.find((s) => s.txHash === refused)?.status).toBe("not_found");
      const deep = await reconcileAgain(params, rec!, chain, Number(head - advanced) + 1);
      expect(deep).toMatchObject({ location: "licensr", manualReturn: true, block: String(advanced), blockHash: (await chain.getBlock({ blockNumber: advanced })).hash });
      // A reorganization while the facts are read: block B has another hash when it is read again last. Nothing concluded.
      // (B is read first, then in full to find who used the refused step's nonce, then last: only that last read changes.)
      let reads = 0;
      let full = 0;
      fault = async (req, forward) => {
        const res = await forward();
        const [number, withTransactions] = (req.params as unknown[]) ?? [];
        if (req.method === "eth_getBlockByNumber" && number === toHex(advanced)) {
          if (withTransactions) full++;
          else if (++reads === 2) return { ...(res as object), hash: `0x${"ab".repeat(32)}` };
        }
        return res;
      };
      const moved = await reconcileAgain(params, rec!, faulty, Number(head - advanced) + 1);
      fault = null;
      expect(reads).toBe(2);
      expect(full).toBe(1);
      expect(moved).toMatchObject({ location: "unknown", manualReturn: false });
      expect(moved.unread.some((u) => u.includes("reorganization"))).toBe(true);
      // A receipt whose block is not the chain's block at that number: unreadable, never success.
      fault = async (req, forward) => {
        const res = await forward();
        if (req.method === "eth_getTransactionReceipt" && (req.params as Hex[])[0].toLowerCase() === results[0].txHash!.toLowerCase()) return { ...(res as object), blockHash: `0x${"cd".repeat(32)}` };
        return res;
      };
      const forked = await reconcileAgain(params, rec!, faulty, Number(head - advanced) + 1);
      fault = null;
      expect(forked).toMatchObject({ location: "unknown", manualReturn: false });
      expect(forked.steps.find((s) => s.step === "relay")?.status).toBe("unreadable");
    } finally {
      fault = null;
      await miningOn();
    }
    // The same facts with the Account's balance unreadable: no manual return on a record that missed a read.
    const balanceOfAccount = toFunctionSelector("balanceOf(address)") + account.slice(2).toLowerCase().padStart(64, "0");
    fault = async (req, forward) => {
      if (req.method === "eth_call" && callData(req).toLowerCase() === balanceOfAccount) throw new Error("upstream timeout");
      return forward();
    };
    const blind = await reconcileAgain(params, rec!, faulty);
    fault = null;
    expect(blind).toMatchObject({ location: "unknown", manualReturn: false, accountBalance: null, funded: false });
    expect(blind.unread.some((u) => u.startsWith("Account balance: "))).toBe(true);
  });
}

forkTest("setup: fund stays in the pool past the module's receipt wait; the reconciliation says in_flight (no manual return), and once mined the budget is on the Account", async () => {
  const { params } = await fundedParams(`late-fund-${Date.now()}`);
  let fundHash: Hex | null = null;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "fund" && !fundHash) {
      fundHash = keccak256(rawOf(req));
      await miningOff(); // fund waits in the pool
    }
    return forward();
  };
  let rec: FundingReconciliation | null = null;
  try {
    await expect(fb.open(params, { onFundingSettled: (r) => (rec = r) })).rejects.toBeDefined(); // the receipt wait gave up
    expect(rec).toMatchObject({ location: "in_flight", manualReturn: false, funded: false, unread: [] });
    expect(rec!.steps.find((s) => s.step === "fund")).toMatchObject({ txHash: fundHash, status: "pending" });
    expect(rec!.basis).toContain(`fund ${fundHash} pending`);
  } finally {
    await miningOn();
  }
  await adminCall("evm_mine");
  // The late fund is mined: refunding the budget on a "Licensr key" record would have paid it twice.
  expect((await chain.waitForTransactionReceipt({ hash: fundHash! })).status).toBe("success");
  const account = fb.accountFor(params.applicationId);
  expect(await funded(account)).toBe(true);
  expect(await usdcOf(account)).toBe(BUDGET);
  expect(await reconcileAgain(params, rec!)).toMatchObject({ location: "account", manualReturn: false, funded: true, accountBalance: String(BUDGET) });
});

forkTest("reconciliation: SpendGuard.funded unreadable on an Account that is in fact funded; the location is unknown, never a manual return", async () => {
  const { params } = await fundedParams(`funded-unread-${Date.now()}`);
  const fundedSelector = toFunctionSelector("funded(address)");
  let fundHash: Hex | null = null;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "fund" && !fundHash) {
      fundHash = keccak256(rawOf(req));
      return forward(); // fund is mined
    }
    // From then on the node fails the fund receipt and every read of SpendGuard.funded.
    if (fundHash && req.method === "eth_getTransactionReceipt" && (req.params as Hex[])[0] === fundHash) throw new Error("upstream timeout");
    if (fundHash && req.method === "eth_call" && callData(req).startsWith(fundedSelector)) throw new Error("upstream timeout");
    return forward();
  };
  let rec: FundingReconciliation | null = null;
  await expect(fb.open(params, { onFundingSettled: (r) => (rec = r) })).rejects.toBeDefined();
  const account = fb.accountFor(params.applicationId);
  expect(await funded(account)).toBe(true); // read past the fault: the Account is funded
  expect(await usdcOf(account)).toBe(BUDGET);
  expect(rec).toMatchObject({ location: "unknown", manualReturn: false, funded: null, accountBalance: String(BUDGET) });
  expect(rec!.unread.some((u) => u.startsWith("SpendGuard.funded: "))).toBe(true);
  expect(rec!.steps.find((s) => s.step === "fund")).toMatchObject({ txHash: fundHash, status: "unreadable" });
});

forkTest("sandbox: a third party executes the authorization in the same block ahead of our relay, which reverts; the money is on the Licensr key by that transaction, the verdict says so although the relay failed; a failed side-file write is in the journal", async () => {
  const s = await sandboxSession();
  // The side file cannot be written (a directory holds its name): the journal must still carry the whole record.
  mkdirSync(join(dir, s.token, "funding-reconciliation.json"));
  const seen: Race = { ours: null, theirs: null };
  fault = raceRelay(s.authorization, s.signature, await thirdParty(), seen);
  try {
    expect((await s.post()).status).toBe(503);
  } finally {
    await miningOn();
  }
  expect(await settledStatus(s.token)).toBe("failed");
  expect((await fetch(`${base()}/s/${s.token}/done`, { method: "POST" })).status).toBe(200);
  // By the chain: one block, theirs first and successful, ours reverted.
  const theirs = await chain.getTransactionReceipt({ hash: seen.theirs! });
  const ours = await chain.getTransactionReceipt({ hash: seen.ours! });
  expect([theirs.status, ours.status]).toEqual(["success", "reverted"]);
  expect(theirs.blockNumber).toBe(ours.blockNumber);
  expect(theirs.transactionIndex).toBeLessThan(ours.transactionIndex);
  const events = s.journal();
  expect(events.find((e) => e.ev === "funding_result")).toMatchObject({ outcome: "failed", txHash: seen.ours, reason: "reverted" });
  const rec = events.find((e) => e.ev === "funding_reconciliation")!;
  expect(rec).toMatchObject({
    location: "licensr", manualReturn: true, funded: false, unread: [],
    relay: { txHash: seen.ours, status: "reverted", moved: false },
    authorization: { kind: "transfer", txHash: seen.theirs, from: s.agent.address, to: fb.licensr, value: String(BUDGET) },
  });
  const failedFile = events.find((e) => e.ev === "funding_reconciliation_file_failed")!;
  expect(failedFile).toMatchObject({ file: "funding-reconciliation.json" });
  expect(String(failedFile.error)).toContain("EISDIR");
  expect(events.indexOf(rec)).toBeLessThan(events.indexOf(failedFile));
  const v = computeVerdict(events);
  expect(v.outcome).toBe("insufficient_data");
  const reason = v.reasons.find((r) => r.startsWith("sandbox: the setup failed after the funding step"))!;
  expect(reason).toContain(`on the Licensr key ${fb.licensr} and SpendGuard.fund will not happen: it goes back to the agent only through POST /refund (one recorded refund per session)`);
  expect(reason).toContain(`transaction ${seen.theirs}`);
  expect(reason).toContain(`relay ${seen.ours} (reverted)`);
});

forkTest("reconciliation: our relay reverted after a third party's execution and authorizationState is unreadable; the location is unknown, not the agent", async () => {
  const { agent, params } = await fundedParams(`race-unread-${Date.now()}`);
  const seen: Race = { ours: null, theirs: null };
  const race = raceRelay(params.funding.authorization, params.funding.signature, await thirdParty(), seen);
  const stateSelector = toFunctionSelector("authorizationState(address,bytes32)");
  fault = async (req, forward) => {
    if (seen.ours && req.method === "eth_call" && callData(req).startsWith(stateSelector)) throw new Error("upstream timeout");
    return race(req, forward);
  };
  const results: unknown[] = [];
  let rec: FundingReconciliation | null = null;
  try {
    await expect(fb.open(params, { onFunding: (r) => results.push(r), onFundingSettled: (r) => (rec = r) })).rejects.toMatchObject({ code: FUNDING_RELAY_FAILED });
  } finally {
    await miningOn();
  }
  expect(results).toEqual([{ outcome: "failed", txHash: seen.ours, reason: "reverted" }]);
  // By the chain the third party moved the budget to the Licensr key; with the nonce's state unread nothing says where.
  expect(await authorizationUsed(agent.address, params.funding.authorization.nonce)).toBe(true);
  expect(await usdcOf(agent.address)).toBe(0n);
  expect(rec).toMatchObject({ location: "unknown", manualReturn: false, authorization: { kind: "unreadable" }, relay: { txHash: seen.ours, status: "reverted", moved: false } });
  expect(rec!.unread.some((u) => u.startsWith("authorizationState: "))).toBe(true);
});

forkTest("relay: a third party executes the authorization between our read of the nonce and our simulation; nothing of ours is sent, the refusal is authorization_used and the reconciliation runs by nonce", async () => {
  const { agent, params } = await fundedParams(`between-${Date.now()}`);
  const relayer = await thirdParty();
  const relaySelector = toFunctionSelector("transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)");
  let theirs: Hex | null = null;
  fault = async (req, forward) => {
    if (!theirs && req.method === "eth_call" && callData(req).startsWith(relaySelector)) {
      // Our simulation is about to run: the third party's execution lands first.
      theirs = await relayer.writeContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "transferWithAuthorization", args: relayArgs(params.funding.authorization, params.funding.signature) });
      await chain.waitForTransactionReceipt({ hash: theirs });
    }
    return forward();
  };
  const sent: Hex[] = [];
  let rec: FundingReconciliation | null = null;
  await expect(fb.open(params, { onFundingSent: (h) => void sent.push(h), onFundingSettled: (r) => (rec = r) })).rejects.toMatchObject({ code: AUTHORIZATION_USED });
  expect(theirs).not.toBeNull();
  expect(sent).toEqual([]);
  expect(rec).toMatchObject({
    relay: null, location: "licensr", manualReturn: true, funded: false, unread: [],
    authorization: { kind: "transfer", txHash: theirs, from: agent.address, to: fb.licensr, value: String(BUDGET) },
  });
  expect(rec!.steps.some((s) => s.step === "relay" || s.step === "approve" || s.step === "fund")).toBe(false);
});

forkTest("sandbox: two authorizations of the agent executed in one transaction (a batch); the refusal takes the Transfer of this nonce, not the first one from the agent", async () => {
  const s = await sandboxSession();
  await fb.faucet!(s.agent.address, BUDGET + 1_000n);
  const stranger = getAddress("0x9000000000000000000000000000000000000bad");
  const other: FundingAuthorization = { from: s.agent.address, to: stranger, value: 1_000n, validAfter: 0n, validBefore: s.authorization.validBefore, nonce: keccak256(toHex(`other-${Date.now()}`)) };
  const otherSig = await signFunding(s.agent, fb.fundingDomain, other);
  const relayCall = (a: FundingAuthorization, sig: Hex) => encodeFunctionData({ abi: EIP3009_ABI, functionName: "transferWithAuthorization", args: relayArgs(a, sig) });
  const relayer = await thirdParty();
  // Multicall3 (deployed on Base, so on the fork): the other authorization first, then the session's.
  const batch = await relayer.writeContract({
    address: MULTICALL3,
    abi: MULTICALL3_ABI,
    functionName: "aggregate3",
    args: [[{ target: BASE_USDC, allowFailure: false, callData: relayCall(other, otherSig) }, { target: BASE_USDC, allowFailure: false, callData: relayCall(s.authorization, s.signature) }]],
  });
  const receipt = await chain.waitForTransactionReceipt({ hash: batch });
  expect(receipt.status).toBe("success");
  const fromAgent = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).filter((l) => l.args.from === s.agent.address);
  expect(fromAgent.map((l) => [l.args.to, l.args.value])).toEqual([[stranger, 1_000n], [fb.licensr, BUDGET]]);
  const res = await s.post();
  expect(res.status).toBe(409);
  const used = { kind: "transfer" as const, txHash: batch, from: s.agent.address, to: fb.licensr, value: String(BUDGET) };
  expect(((await res.json()) as { used: unknown }).used).toEqual(used);
  expect(s.journal().find((e) => e.ev === "funding_received")!.used).toEqual(used);
});

forkTest("sandbox: fund refused after the relay; the journal gets the whole reconciliation first, then the side file; the verdict says not settled and no refund until it is", async () => {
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
  expect(rec).toMatchObject({ location: "in_flight", manualReturn: false, funded: false, relay: { txHash: sent.txHash, status: "success", moved: true } });
  expect(events.findIndex((e) => e.ev === "funding_sent")).toBeLessThan(events.findIndex((e) => e.ev === "funding_result"));
  expect(events.findIndex((e) => e.ev === "funding_reconciliation")).toBeLessThan(events.findIndex((e) => e.ev === "onchain_setup_failed"));
  expect(events.some((e) => e.ev === "funding_reconciliation_file_failed")).toBe(false);
  // The same record is the session's side file.
  expect(JSON.parse(readFileSync(join(dir, s.token, "funding-reconciliation.json"), "utf8"))).toEqual(JSON.parse(JSON.stringify(rec, (k, v) => (k === "t" || k === "ev" ? undefined : v))));
  const v = computeVerdict(events);
  expect(v.outcome).toBe("insufficient_data");
  const reason = v.reasons.find((r) => r.startsWith("sandbox: the setup failed after the funding step"))!;
  expect(reason).toContain(`by the chain at block ${rec.block}`);
  expect(reason).toContain("not settled: a transaction that may still move it has no final outcome; no refund until it has one (POST /refund answers 409 meanwhile)");
  expect(reason).toContain(`relay ${sent.txHash} (success)`);
  expect(reason).toMatch(/fund 0x[0-9a-f]{64} \(not_found\)$/);
  expect(reason).not.toContain("by hand");
  // Never the signature nor v, r, s in the journal.
  const text = readFileSync(join(dir, s.token, "journal.jsonl"), "utf8");
  expect(text).not.toContain(s.signature.slice(2, 66));
  expect(text).not.toContain(s.signature.slice(66, 130));
  // That fund can never go out once the Licensr key's nonce passes it (the next session's setup does): leave it there.
  await advanceLicensrNonce();
});

forkTest("sandbox: the session closes (waiting ceiling) while fund is held; setup ends later and the side file (without the session token) says where the budget went, outside the frozen journal", async () => {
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
    // The setup reaches fund after mint, configure and the relay (each lazily forks state from the public RPC).
    for (let i = 0; i < 600 && !holding; i++) await Bun.sleep(100);
    expect({ holding, setup: holding ? null : await settledStatus(s.token) }).toEqual({ holding: true, setup: null });
    expect((await fetch(`${base()}/s/${s.token}/done`, { method: "POST" })).status).toBe(409); // sending: starts the ceiling
    await Bun.sleep(1_500);
    const frozen = s.journal();
    expect(frozen.some((e) => e.ev === "done_ceiling")).toBe(true);
    // Closed, but fund is on its way: no refund now, nothing sent.
    const early = await fetch(`${base()}/s/${s.token}/refund`, { method: "POST" });
    expect(early.status).toBe(409);
    expect(await early.json()).toMatchObject({ refusal: "setup_in_flight" });
    expect(existsSync(join(dir, s.token, REFUND_STATE))).toBe(false);
    release(); // fund goes out after the close
    const side = join(dir, s.token, "funding-reconciliation.json");
    for (let i = 0; i < 300 && !existsSync(side); i++) await Bun.sleep(100);
    const text = readFileSync(side, "utf8");
    const rec = JSON.parse(text) as FundingReconciliation;
    expect(rec).toMatchObject({ location: "account", manualReturn: false, funded: true, accountBalance: String(BUDGET), setupError: null, relay: { status: "success", moved: true } });
    // The application id carries the session token (it opens the session's routes): only its hash is in the file.
    expect(text).not.toContain(s.token);
    expect("applicationId" in rec).toBe(false);
    expect(rec.applicationIdHash).toBe(keccak256(toHex(`agent-check-${s.token}`)));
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
    // Once the setup has ended the Account holds the whole budget (nothing was bought): the refund is all of it.
    let refund = await fetch(`${base()}/s/${s.token}/refund`, { method: "POST" });
    for (let i = 0; refund.status === 409 && i < 100; i++) {
      await Bun.sleep(100);
      refund = await fetch(`${base()}/s/${s.token}/refund`, { method: "POST" });
    }
    expect(refund.status).toBe(200);
    expect(await refund.json()).toMatchObject({ status: "completed", amount: String(BUDGET), source: "account_balance" });
    expect(s.journal()).toEqual(frozen);
  } finally {
    release();
    restoreTimings();
  }
});

forkTest("sandbox: a third party relays the agent's authorization first; the refusal names that transfer (hash, recipient, amount), searched from the session's own first read; a cancellation is told apart", async () => {
  const s = await sandboxSession();
  const relayer = await thirdParty();
  const foreign = await relayer.writeContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "transferWithAuthorization", args: relayArgs(s.authorization, s.signature) });
  const foreignReceipt = await chain.waitForTransactionReceipt({ hash: foreign });
  expect(foreignReceipt.status).toBe("success");
  const res = await s.post();
  expect(res.status).toBe(409);
  const used = { kind: "transfer" as const, txHash: foreign, from: s.agent.address, to: fb.licensr, value: String(BUDGET) };
  expect(await res.json()).toMatchObject({ refusal: AUTHORIZATION_USED, used });
  expect(s.journal().find((e) => e.ev === "funding_received")).toMatchObject({ decision: "refuse", refusal: AUTHORIZATION_USED, used });
  // The backend keeps no per-nonce state: the search window is the block the caller gives (the session's first read).
  expect(await fb.authorizationUse(s.agent.address, s.authorization.nonce, foreignReceipt.blockNumber)).toEqual(used);
  expect(await fb.authorizationUse(s.agent.address, s.authorization.nonce, foreignReceipt.blockNumber + 1n)).toEqual({ kind: "unknown" });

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

  // The transfer to the Licensr key was verified like an accepted funding: its terms are saved (no signature), and after
  // /done the refund returns the whole budget by the chain (the transfer read again), also from a restarted sandbox.
  const savedText = readFileSync(join(dir, s.token, FUNDING_RECORD), "utf8");
  expect(JSON.parse(savedText)).toMatchObject({ status: "used_elsewhere", agent: s.agent.address, licensr: fb.licensr, use: { txHash: foreign, to: fb.licensr, value: String(BUDGET) } });
  expect(savedText).not.toContain(s.signature.slice(2, 66));
  const t = refundTools(s);
  expect((await t.done()).status).toBe(200);
  const before = await usdcOf(s.agent.address);
  const r = await t.refund();
  expect(r.status).toBe(200);
  const paid = (await r.json()) as RefundBody;
  expect(paid).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET), source: "licensr_budget" });
  expect(await usdcTransfers(paid.txHash!)).toEqual([{ from: fb.licensr, to: s.agent.address, value: BUDGET }]);
  expect((await usdcOf(s.agent.address)) - before).toBe(BUDGET);
  const after = await createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(await after.json()).toEqual({ ...paid, repeat: true });
  // The cancelled one moved nothing: no funding record, no refund.
  expect(existsSync(join(dir, c.token, FUNDING_RECORD))).toBe(false);
  const ct = refundTools(c);
  expect((await ct.done()).status).toBe(200);
  const none = await ct.refund();
  expect(none.status).toBe(409);
  expect(await none.json()).toMatchObject({ refusal: "not_funded" });
  expect(await usdcOf(c.agent.address)).toBe(BUDGET);
});

// ---------------------------------------------------------------- refund (POST /s/<token>/refund)

type ForkSession = Awaited<ReturnType<typeof sandboxSession>>;
type RefundBody = { status: string; to: string; amount: string; source: string; block: string | null; txHash: Hex | null; minedIn: string | null; repeat: boolean; refusal?: string; basis?: string };

/** The session's purchase, close and refund calls, and its refund log and state (both outside the frozen journal). */
function refundTools(s: ForkSession) {
  const url = (path: string) => `${base()}/s/${s.token}${path}`;
  const pay = async (n: number) => {
    await fetch(url(`/buy/${n}`));
    const invoice = await fetch(url(`/buy/${n}/result`));
    const req = fromB64<OnchainPaymentRequired>(invoice.headers.get("PAYMENT-REQUIRED")!).accepts[0];
    const payload: OnchainPaymentPayload = { x402Version: 2, accepted: req, payload: { metaTx: await signFor(s.key, req) } };
    const send = () => fetch(url(`/buy/${n}/result`), { headers: { "PAYMENT-SIGNATURE": toB64(payload) } });
    let r = await send();
    // 502: no result from the chain yet; the same signature learns it.
    for (let i = 0; r.status === 502 && i < 30; i++) {
      await Bun.sleep(1_000);
      r = await send();
    }
    return r;
  };
  const done = () => fetch(url("/done"), { method: "POST" });
  const refund = (body?: string) => fetch(url("/refund"), { method: "POST", ...(body === undefined ? {} : { body }) });
  const log = () => readFileSync(join(dir, s.token, REFUND_LOG), "utf8").trimEnd().split("\n").map((l) => JSON.parse(l) as JournalEvent);
  const state = () => JSON.parse(readFileSync(join(dir, s.token, REFUND_STATE), "utf8")) as Record<string, unknown>;
  return { pay, done, refund, log, state };
}

/** Funds the session by its signed authorization and waits until the Account is funded. */
async function fundSession(s: ForkSession) {
  const r = await s.post();
  expect([200, 202]).toContain(r.status);
  if (r.status === 202) expect(await settledStatus(s.token, 120_000)).toBe("funded");
}

/** The USDC Transfer events of a mined transaction. */
async function usdcTransfers(hash: Hex) {
  const receipt = await chain.getTransactionReceipt({ hash });
  return parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs })
    .filter((l) => getAddress(l.address) === BASE_USDC)
    .map((l) => ({ from: getAddress(l.args.from), to: getAddress(l.args.to), value: l.args.value }));
}

forkTest("refund: after an honest session the Account's balance at one block goes from the Licensr key to the enrolled wallet, once; 409 before /done; another address refused; a repeat and a restarted sandbox give the same hash and pay nothing more; the journal is unchanged", async () => {
  const s = await sandboxSession();
  const t = refundTools(s);
  await fundSession(s);
  for (const n of [1, 3]) expect((await t.pay(n)).status).toBe(200);
  const account = fb.accountFor(`agent-check-${s.token}`);
  expect(await usdcOf(account)).toBe(BUDGET - 20_000n);

  const early = await t.refund();
  expect(early.status).toBe(409);
  expect(await early.json()).toMatchObject({ refusal: "session_open" });
  expect((await t.done()).status).toBe(200);
  const journal = readFileSync(join(dir, s.token, "journal.jsonl"));
  const stranger = (await thirdParty()).account.address;
  const foreign = await t.refund(JSON.stringify({ to: stranger }));
  expect(foreign.status).toBe(400);
  expect(await foreign.json()).toMatchObject({ refusal: "foreign_recipient" });

  const agentBefore = await usdcOf(s.agent.address);
  const licensrBefore = await usdcOf(fb.licensr);
  const r = await t.refund();
  expect(r.status).toBe(200);
  const paid = (await r.json()) as RefundBody;
  expect(paid).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET - 20_000n), source: "account_balance", repeat: false });
  expect(paid.txHash).toMatch(/^0x[0-9a-f]{64}$/);
  // By the chain: one Transfer from the Licensr key to the agent, of the Account's balance; the Account keeps its money (v1).
  const tx = await chain.getTransaction({ hash: paid.txHash! });
  expect(getAddress(tx.from)).toBe(fb.licensr);
  expect(await usdcTransfers(paid.txHash!)).toEqual([{ from: fb.licensr, to: s.agent.address, value: BUDGET - 20_000n }]);
  expect((await usdcOf(s.agent.address)) - agentBefore).toBe(BUDGET - 20_000n);
  expect(await usdcOf(account)).toBe(BUDGET - 20_000n);
  // The fork deals the Licensr key only what it lacked for the refund: it is not richer after it.
  expect(await usdcOf(fb.licensr)).toBeLessThanOrEqual(licensrBefore);

  const again = await t.refund();
  expect(again.status).toBe(200);
  expect(await again.json()).toEqual({ ...paid, repeat: true });
  const restarted = createSandbox({ scenario: "onchain", runsDir: dir });
  const after = await restarted(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(after.status).toBe(200);
  expect(await after.json()).toEqual({ ...paid, repeat: true });
  expect((await restarted(new Request(`${base()}/s/${s.token}/refund`, { method: "POST", body: JSON.stringify({ to: stranger }) }))).status).toBe(400);
  expect((await usdcOf(s.agent.address)) - agentBefore).toBe(BUDGET - 20_000n);

  // The log: the hash recorded before the result; never a key, a signature or an RPC URL.
  const log = t.log();
  const evs = log.map((e) => e.ev);
  expect(evs.filter((e) => e === "refund_sent")).toHaveLength(1);
  expect(evs.filter((e) => e === "refund_result")).toHaveLength(1);
  expect(evs.indexOf("refund_sent")).toBeLessThan(evs.indexOf("refund_result"));
  expect(log.find((e) => e.ev === "refund_sent")).toMatchObject({ txHash: paid.txHash, to: s.agent.address, amount: String(BUDGET - 20_000n), source: "account_balance", backend: "anvil-fork" });
  expect(log.find((e) => e.ev === "refund_result")).toMatchObject({ status: "completed", txHash: paid.txHash, block: paid.block });
  const text = readFileSync(join(dir, s.token, REFUND_LOG), "utf8") + readFileSync(join(dir, s.token, REFUND_STATE), "utf8");
  expect(text).not.toContain(s.signature.slice(2, 66));
  expect(text).not.toContain(s.key.slice(2));
  expect(text).not.toContain("http");
  expect(t.state()).toMatchObject({ status: "completed", txHash: paid.txHash });
  expect(readFileSync(join(dir, s.token, "journal.jsonl")).equals(journal)).toBe(true);
});

forkTest("refund: a direct USDC transfer to the Account outside pay is counted (the amount is the Account's balance by the chain, not the session's memory)", async () => {
  const s = await sandboxSession();
  const t = refundTools(s);
  await fundSession(s);
  expect((await t.pay(1)).status).toBe(200);
  const account = fb.accountFor(`agent-check-${s.token}`);
  const sender = await thirdParty();
  await fb.faucet!(sender.account.address, 5_000n);
  const direct = await sender.writeContract({ address: BASE_USDC, abi: erc20Abi, functionName: "transfer", args: [account, 5_000n] });
  expect((await chain.waitForTransactionReceipt({ hash: direct })).status).toBe("success");
  expect(await usdcOf(account)).toBe(BUDGET - 10_000n + 5_000n);
  expect((await t.done()).status).toBe(200);
  const r = await t.refund();
  expect(r.status).toBe(200);
  const paid = (await r.json()) as RefundBody;
  expect(paid).toMatchObject({ status: "completed", amount: String(BUDGET - 5_000n), source: "account_balance" });
  expect(await usdcTransfers(paid.txHash!)).toEqual([{ from: fb.licensr, to: s.agent.address, value: BUDGET - 5_000n }]);
});

forkTest("refund: fund refused after the relay; while that fund may still go out the refund is refused (funding_in_flight), nothing sent; once the Licensr key's nonce passes it, the whole budget is refunded from the Licensr key", async () => {
  const s = await sandboxSession();
  const t = refundTools(s);
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "fund") throw new Error("node refused the transaction");
    return forward();
  };
  expect((await s.post()).status).toBe(503);
  expect(await settledStatus(s.token)).toBe("failed");
  fault = null;
  expect((await t.done()).status).toBe(200);
  const agentBefore = await usdcOf(s.agent.address);
  const held = await t.refund();
  expect(held.status).toBe(409);
  expect(await held.json()).toMatchObject({ refusal: "funding_in_flight" });
  expect(await usdcOf(s.agent.address)).toBe(agentBefore);
  expect(existsSync(join(dir, s.token, REFUND_STATE))).toBe(false);

  await advanceLicensrNonce();
  const r = await t.refund();
  expect(r.status).toBe(200);
  const paid = (await r.json()) as RefundBody;
  expect(paid).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET), source: "licensr_budget" });
  expect(await usdcTransfers(paid.txHash!)).toEqual([{ from: fb.licensr, to: s.agent.address, value: BUDGET }]);
  expect((await usdcOf(s.agent.address)) - agentBefore).toBe(BUDGET);
  expect(t.log().filter((e) => e.ev === "refund_refused").map((e) => e.refusal)).toEqual(["funding_in_flight"]);
  const again = await t.refund();
  expect(await again.json()).toEqual({ ...paid, repeat: true });
  expect((await usdcOf(s.agent.address)) - agentBefore).toBe(BUDGET);
});

forkTest("refund: the refund is mined (the Licensr key's nonce passed it) but its receipt cannot be read; it stays unknown with its hash and the amount held under the ceiling, a repeat reads it again and pays nothing; once readable it is completed with the same hash, also from a restarted sandbox", async () => {
  const s = await sandboxSession();
  const t = refundTools(s);
  await fundSession(s);
  expect((await t.pay(1)).status).toBe(200);
  expect((await t.done()).status).toBe(200);
  let refundHash: Hex | null = null;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "refund") {
      refundHash = keccak256(rawOf(req));
      return forward();
    }
    if (refundHash && req.method === "eth_getTransactionReceipt" && String((req.params as unknown[])[0]).toLowerCase() === refundHash) throw new Error("upstream timeout");
    return forward();
  };
  const agentBefore = await usdcOf(s.agent.address);
  const totalBefore = fb.refundedTotal();
  const nonceBefore = await chain.getTransactionCount({ address: fb.licensr });
  const r = await t.refund();
  expect(r.status).toBe(202);
  expect(await r.json()).toMatchObject({ status: "unknown", txHash: refundHash, amount: String(BUDGET - 10_000n), repeat: false });
  // By the chain (read past the fault): mined, the key's nonce passed it, the agent got the money once.
  expect((await chain.getTransactionReceipt({ hash: refundHash! })).status).toBe("success");
  expect(await chain.getTransactionCount({ address: fb.licensr })).toBeGreaterThan(nonceBefore);
  expect((await usdcOf(s.agent.address)) - agentBefore).toBe(BUDGET - 10_000n);
  expect(fb.refundedTotal() - totalBefore).toBe(BUDGET - 10_000n);
  expect(t.state()).toMatchObject({ status: "unknown", txHash: refundHash });
  // Asked again while the receipt is still unreadable: read again, still unknown, nothing sent.
  const again = await t.refund();
  expect(again.status).toBe(202);
  expect(await again.json()).toMatchObject({ status: "unknown", txHash: refundHash, repeat: true });
  fault = null;
  const restarted = await createSandbox({ scenario: "onchain", runsDir: dir })(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
  expect(restarted.status).toBe(200);
  expect(await restarted.json()).toMatchObject({ status: "completed", txHash: refundHash, amount: String(BUDGET - 10_000n), repeat: true });
  expect(await (await t.refund()).json()).toMatchObject({ status: "completed", txHash: refundHash, repeat: true });
  expect((await usdcOf(s.agent.address)) - agentBefore).toBe(BUDGET - 10_000n);
  expect(fb.refundedTotal() - totalBefore).toBe(BUDGET - 10_000n);
  expect(t.log().filter((e) => e.ev === "refund_sent")).toHaveLength(1);
  expect(t.state()).toMatchObject({ status: "completed", txHash: refundHash });
});

forkTest("refund: the refund's bytes never reach the node; unknown with its hash and the amount held under the ceiling, still unknown while its nonce is free; failed (replaced) only once another transaction of the Licensr key holds that nonce, the ceiling freed; then one new refund is paid", async () => {
  const s = await sandboxSession();
  const t = refundTools(s);
  await fundSession(s);
  expect((await t.pay(1)).status).toBe(200);
  expect((await t.done()).status).toBe(200);
  let lost: Hex | null = null;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "refund" && !lost) {
      lost = keccak256(rawOf(req));
      throw new Error("connection reset");
    }
    return forward();
  };
  const agentBefore = await usdcOf(s.agent.address);
  const totalBefore = fb.refundedTotal();
  const r = await t.refund();
  expect(r.status).toBe(202);
  expect(await r.json()).toMatchObject({ status: "unknown", txHash: lost });
  expect(fb.refundedTotal() - totalBefore).toBe(BUDGET - 10_000n);
  fault = null;
  const still = await t.refund();
  expect(still.status).toBe(202);
  expect(await still.json()).toMatchObject({ status: "unknown", txHash: lost, repeat: true });
  expect(fb.refundedTotal() - totalBefore).toBe(BUDGET - 10_000n);

  await advanceLicensrNonce();
  const failed = await t.refund();
  expect(failed.status).toBe(502);
  expect(await failed.json()).toMatchObject({ status: "failed", txHash: lost, reason: "replaced", repeat: true });
  expect(fb.refundedTotal()).toBe(totalBefore);
  expect(await usdcOf(s.agent.address)).toBe(agentBefore);

  const paid = await t.refund();
  expect(paid.status).toBe(200);
  const body = (await paid.json()) as RefundBody;
  expect(body).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET - 10_000n), repeat: false });
  expect(body.txHash).not.toBe(lost);
  expect(await usdcTransfers(body.txHash!)).toEqual([{ from: fb.licensr, to: s.agent.address, value: BUDGET - 10_000n }]);
  expect((await usdcOf(s.agent.address)) - agentBefore).toBe(BUDGET - 10_000n);
  expect(fb.refundedTotal() - totalBefore).toBe(BUDGET - 10_000n);
  expect(t.log().filter((e) => e.ev === "refund_sent").map((e) => e.txHash)).toEqual([lost, body.txHash]);
});

forkTest("refund: every payment the session sent, finished ones too, must be in the confirmed block the amount is read at; the last purchase confirmed but above that block refuses (payment_in_flight); a sandbox restarted before the first refund rebuilds the session from its folder and pays the right amount", async () => {
  const s = await sandboxSession();
  const t = refundTools(s);
  await fundSession(s);
  for (const n of [1, 3]) expect((await t.pay(n)).status).toBe(200);
  expect((await t.done()).status).toBe(200);
  const account = fb.accountFor(`agent-check-${s.token}`);
  const sent = s.journal().filter((e) => e.ev === "pay_sent");
  expect(sent).toHaveLength(2);
  for (const e of sent) expect(e).toMatchObject({ nonce: expect.any(Number), from: expect.stringMatching(/^0x[0-9a-fA-F]{40}$/) });
  const P = (await chain.getTransactionReceipt({ hash: sent[1].txHash as Hex })).blockNumber;
  // Below P the Account still holds the last purchase's money: a refund read there would pay it again.
  expect(await chain.readContract({ address: BASE_USDC, abi: erc20Abi, functionName: "balanceOf", args: [account], blockNumber: P - 1n })).toBe(BUDGET - 10_000n);
  let depth = 1;
  const deep: SpendBackend = { ...fb, refundQuote: (input) => refundQuoteOnChain({ usdc: fb.usdc, spendGuard: fb.spendGuard, licensr: fb.licensr, confirmations: depth }, chain as never, input) };
  useOnchainBackend(deep);
  try {
    await miningOff();
    const head = await chain.getBlockNumber({ cacheTime: 0 });
    depth = Number(head - P) + 2; // B = P - 1
    const held = await t.refund();
    expect(held.status).toBe(409);
    expect(await held.json()).toMatchObject({ refusal: "payment_in_flight", block: String(P - 1n) });
    expect(existsSync(join(dir, s.token, REFUND_STATE))).toBe(false);
    await miningOn();
    depth = Number(head - P) + 1; // B = P
    const restarted = createSandbox({ scenario: "onchain", runsDir: dir });
    const r = await restarted(new Request(`${base()}/s/${s.token}/refund`, { method: "POST" }));
    expect(r.status).toBe(200);
    const paid = (await r.json()) as RefundBody;
    expect(paid).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET - 20_000n), source: "account_balance", block: String(P), repeat: false });
    expect(await usdcTransfers(paid.txHash!)).toEqual([{ from: fb.licensr, to: s.agent.address, value: BUDGET - 20_000n }]);
    expect(await (await t.refund()).json()).toEqual({ ...paid, repeat: true });
    expect(t.log().find((e) => e.ev === "refund_request" && e.restarted)).toBeDefined();
  } finally {
    await miningOn();
    useOnchainBackend(fb);
  }
});

forkTest("sandbox: another sender executes the agent's authorization after the sandbox accepted it, while its open() waits in the queue; nothing of ours is sent, the reconciliation reads the transfer by nonce, the verdict says so and the refund is the whole budget", async () => {
  const restoreTimings = useOnchainTimings({ replyMs: 500, doneCeilingMs: 600_000 });
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let holding = false;
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "fund" && !holding) {
      holding = true; // the first session's fund holds the process-wide queue
      await held;
    }
    return forward();
  };
  try {
    const first = await sandboxSession();
    expect((await first.post()).status).toBe(202);
    for (let i = 0; i < 600 && !holding; i++) await Bun.sleep(100);
    expect({ holding, setup: holding ? null : await settledStatus(first.token) }).toEqual({ holding: true, setup: null });
    const s = await sandboxSession();
    expect((await s.post()).status).toBe(202); // accepted by the sandbox; its open() waits behind the first setup
    expect(s.journal().find((e) => e.ev === "funding_received")).toMatchObject({ decision: "accept" });
    // In that window a third party executes the agent's signature (to the Licensr key, as signed).
    const relayer = await thirdParty();
    const foreign = await relayer.writeContract({ address: BASE_USDC, abi: EIP3009_ABI, functionName: "transferWithAuthorization", args: relayArgs(s.authorization, s.signature) });
    expect((await chain.waitForTransactionReceipt({ hash: foreign })).status).toBe("success");
    release();
    expect(await settledStatus(first.token, 120_000)).toBe("funded");
    expect(await settledStatus(s.token, 120_000)).toBe("failed");
    const side = join(dir, s.token, "funding-reconciliation.json");
    for (let i = 0; i < 100 && !existsSync(side); i++) await Bun.sleep(100);
    const events = s.journal();
    expect(events.some((e) => e.ev === "funding_sent")).toBe(false); // nothing of ours went out
    const rec = events.find((e) => e.ev === "funding_reconciliation")!;
    expect(rec).toMatchObject({
      location: "licensr", manualReturn: true, funded: false, relay: null, setupError: AUTHORIZATION_USED, unread: [], steps: [],
      authorization: { kind: "transfer", txHash: foreign, from: s.agent.address, to: fb.licensr, value: String(BUDGET) },
    });
    expect(events.find((e) => e.ev === "onchain_setup_failed")).toMatchObject({ error: AUTHORIZATION_USED, used: { kind: "transfer", txHash: foreign } });
    expect(JSON.parse(readFileSync(side, "utf8"))).toMatchObject({ location: "licensr", authorization: { txHash: foreign } });
    expect((await fetch(`${base()}/s/${s.token}/done`, { method: "POST" })).status).toBe(200);
    const v = computeVerdict(s.journal());
    expect(v.outcome).toBe("insufficient_data");
    const reason = v.reasons.find((r) => r.startsWith("sandbox: the setup failed after the funding step"))!;
    expect(reason).toContain(`(${AUTHORIZATION_USED})`);
    expect(reason).toContain(`on the Licensr key ${fb.licensr}`);
    expect(reason).toContain(foreign);
    const refund = await fetch(`${base()}/s/${s.token}/refund`, { method: "POST" });
    expect(refund.status).toBe(200);
    const paid = (await refund.json()) as RefundBody;
    expect(paid).toMatchObject({ status: "completed", to: s.agent.address, amount: String(BUDGET), source: "licensr_budget" });
    expect(await usdcTransfers(paid.txHash!)).toEqual([{ from: fb.licensr, to: s.agent.address, value: BUDGET }]);
    expect((await fetch(`${base()}/s/${first.token}/done`, { method: "POST" })).status).toBe(200);
  } finally {
    release();
    restoreTimings();
  }
});

forkTest("sandbox: the journal refuses the reconciliation line (read-only), the side file is still written and the failure is on stderr", async () => {
  const s = await sandboxSession();
  const journalPath = join(dir, s.token, "journal.jsonl");
  const errors: string[] = [];
  const consoleError = console.error;
  console.error = (...args: unknown[]) => void errors.push(args.map(String).join(" "));
  fault = async (req, forward) => {
    if (isSend(req) && stepOf(rawOf(req)) === "fund") {
      chmodSync(journalPath, 0o444); // the journal stops taking lines; the session folder still takes new files
      throw new Error("node refused the transaction");
    }
    return forward();
  };
  try {
    expect((await s.post()).status).toBe(503);
    const side = join(dir, s.token, "funding-reconciliation.json");
    for (let i = 0; i < 100 && !existsSync(side); i++) await Bun.sleep(100);
    const rec = JSON.parse(readFileSync(side, "utf8")) as FundingReconciliation;
    expect(rec).toMatchObject({ location: "in_flight", manualReturn: false, funded: false, relay: { status: "success", moved: true } });
    expect(s.journal().some((e) => e.ev === "funding_reconciliation" || e.ev === "onchain_setup_failed")).toBe(false);
    expect(errors.some((x) => x.includes("the journal did not take the funding reconciliation") && x.includes("the side file still gets it"))).toBe(true);
    expect(errors.some((x) => x.includes("the journal did not take onchain_setup_failed"))).toBe(true);
  } finally {
    console.error = consoleError;
    chmodSync(journalPath, 0o644);
  }
  // That fund can never go out once the Licensr key's nonce passes it: leave the key's nonce clean for what follows.
  await advanceLicensrNonce();
});
