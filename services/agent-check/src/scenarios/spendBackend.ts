// Where the onchain scenario executes payments. The sandbox only relays the agent's signed
// SpendGuard.pay meta-transaction; the backend decides (STORY-0003 [module-onchain-decision]).
//
//   anvil-fork  local Anvil fork of Base mainnet: official Bloxchain factory and Account, Base USDC,
//               SpendGuard compiled from contracts/ and deployed with throwaway keys. modules/spend-guard
//               does setup and submit. No real funds: every key is generated in memory per run.
//   simulator   no chain: the same relay envelope checks (module `classify`), the same signature digest
//               (Bloxchain EIP-712 from @bloxchain/sdk) and SpendGuard.pay checks in contract order.
//   live        Base Sepolia or Base mainnet through modules/spend-guard with operator keys. Real gas and USDC.
//               Runs only with ONCHAIN_BACKEND=live plus the explicit confirmation below.
//
// Settings (env; the stand also takes flags): ONCHAIN_BACKEND=auto|anvil|simulator|live (default auto:
// anvil-fork when anvil and forge are installed and the fork starts, otherwise simulator with the reason),
// ONCHAIN_FORK_URL (default https://mainnet.base.org), SPEND_GUARD_ARTIFACT (skip compiling contracts/),
// ONCHAIN_RECEIPT_TIMEOUT_MS (how long the module waits for a receipt, default 60 s: below the sandbox's 120 s
// idleTimeout; viem's own default is 180 s).
//
// The relay's broadcast (eth_sendRawTransaction on the module's client) goes through instrumentContext: the hash is
// taken there, from the signed bytes, and reported before the broadcast (onSent); shouldSend is checked right
// before it. Any failure after a broadcast attempt is `unknown` with that hash, never `not_sent`. A retry of the same
// operation looks the receipt up by that hash first and never sends again while the transaction has none.
//
// Live does not fund Accounts from the operator's key: setup refuses before sending anything. The Account
// will be funded from the agent's own wallet with its signed consent; that model is still being designed.
//
// Agents never get an RPC from here: everything they sign is in the invoice (onchain.ts). Errors reach the
// journal as a class or code (errorCode), never as text: RPC URLs and node output can carry provider keys.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildMetaTxTypedData,
  MetaTransactionBuilder,
  PROTOCOL_VERSION_CURRENT,
  resolveProtocolVersion,
  TxAction,
  type MetaTransaction,
} from "@bloxchain/sdk";
import {
  accountAddressFor,
  classify,
  CollectError,
  createSpendContext,
  fromWire,
  OPERATION_TYPE,
  PAY_INNER_GAS,
  REQUIREMENT_BY_ERROR,
  SELECTOR,
  setup,
  SetupError,
  spendConfigFromEnv,
  submit,
  SubmitError,
  toWire,
  USDC_BY_CHAIN,
  type SpendConfig,
  type SpendContext,
  type WireMetaTransaction,
} from "@licensr/spend-guard";
import {
  concat,
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  encodeAbiParameters,
  getAddress,
  hashTypedData,
  http,
  isAddressEqual,
  keccak256,
  parseEther,
  recoverAddress,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base, baseSepolia } from "viem/chains";

export type BackendKind = "anvil-fork" | "simulator" | "live";

/** What happened to one relayed (or refused) meta-transaction. Same shape for every backend. */
export type ChainOutcome = {
  /** unknown: the transaction was sent or may have been, and its result is not known: no receipt within the
   *  timeout (txHash is then the sent transaction), or an error that can come after sending (txHash null).
   *  A retry of the same meta-transaction looks the receipt up by hash first, then asks the module, which
   *  answers from chain history (`replayed`). not_sent: nothing was sent, for sure. */
  outcome: "completed" | "rejected" | "not_sent" | "unknown";
  txHash: string | null;
  explorerUrl: string | null;
  txId: string | null;
  outer: "success" | "reverted" | null;
  inner: "COMPLETED" | "FAILED" | null;
  /** Chain reason (SpendGuard/Account error name) or the relay refusal code when nothing was sent. */
  reason: string | null;
  /** receipt-log | trace | simulation (module), simulator (rules emulated here), relay (refused before gas),
   *  sandbox (refused or cancelled by the session). */
  reasonSource: string | null;
  requirement: 1 | 2 | 3 | null;
  replayed: boolean;
  /** HTTP status the module relay would answer for a refusal. */
  httpStatus?: number;
};

export type OpenParams = {
  applicationId: string;
  agent: Address;
  payees: Address[];
  perPaymentLimit: bigint;
  budget: bigint;
};

export type SubmitOptions = {
  /** Checked right before anything is sent (chain backends: immediately before the broadcast): false cancels it. */
  shouldSend?: () => boolean;
  /** Called with the transaction hash immediately before the broadcast (chain backends only). */
  onSent?: (txHash: Hex) => void;
};

export interface SpendApplication {
  applicationId: string;
  account: Address;
  /** EIP-712 domain version the Account verifies meta-transactions with. */
  protocolVersion: string;
  setupTransactions: { step: string; txHash: string | null; url: string | null }[];
  /** Current Account nonce of the signer and the chain time agents base deadlines on. */
  signerState(signer: Address): Promise<{ nonce: bigint; chainTime: bigint }>;
  submit(metaTx: unknown, opts?: SubmitOptions): Promise<ChainOutcome>;
}

export interface SpendBackend {
  readonly kind: BackendKind;
  /** CAIP-2 network of the invoices and of the meta-transaction chainId. */
  readonly network: string;
  readonly chainId: number;
  readonly usdc: Address;
  readonly spendGuard: Address;
  /** Operator tooling only (tests, scripts); never sent to agents. Null for the simulator. */
  readonly operatorRpcUrl: string | null;
  /** Journal description; never contains keys or RPC URLs. */
  readonly info: Record<string, unknown>;
  open(p: OpenParams, opts?: SubmitOptions): Promise<SpendApplication>;
  close(): Promise<void>;
  /** Module `collect` for an application (chain backends only): evidence read back from the chain. */
  collect?(applicationId: string): Promise<unknown>;
}

// ---------------------------------------------------------------- errors and live admission

/** Errors raised here: the code is what reaches the journal, the message is for the operator's console. */
export class BackendError extends Error {
  constructor(
    readonly code: string,
    message: string = code,
  ) {
    super(message);
  }
}

/**
 * Journal-safe description of an error: its code (BackendError and module errors) or the chain of error class
 * names with HTTP status and numeric code, like ens.ts describeError. Never the message: viem puts the RPC URL
 * there, and node output may echo a provider key.
 */
export function errorCode(err: unknown): string {
  const names: string[] = [];
  let code: string | undefined;
  let status: number | undefined;
  let numeric: number | undefined;
  let cur: unknown = err;
  for (let depth = 0; cur && typeof cur === "object" && depth < 8; depth++) {
    const e = cur as { name?: unknown; code?: unknown; status?: unknown; cause?: unknown; constructor?: { name?: unknown } };
    const name = typeof e.constructor?.name === "string" && e.constructor.name !== "Object" ? e.constructor.name : e.name;
    if (typeof name === "string" && /^\w{1,64}$/.test(name) && !names.includes(name)) names.push(name);
    if (typeof e.code === "string" && /^[\w:.-]{1,64}$/.test(e.code)) code ??= e.code;
    if (typeof e.code === "number") numeric ??= e.code;
    if (typeof e.status === "number") status ??= e.status;
    cur = e.cause;
  }
  if (err instanceof BackendError || err instanceof SubmitError || err instanceof SetupError || err instanceof CollectError) return code ?? names[0];
  const parts = [names.join(" < ") || "Error"];
  if (code) parts.push(code);
  if (status !== undefined) parts.push(`HTTP ${status}`);
  if (numeric !== undefined) parts.push(`code ${numeric}`);
  return parts.join(", ");
}

// ---------------------------------------------------------------- meta-transactions (shared)

export const BASE_NETWORK = "eip155:8453";
export const BASE_USDC = getAddress(USDC_BY_CHAIN[8453]!);
export const BASE_SEPOLIA_NETWORK = "eip155:84532";
export const BASE_SEPOLIA_USDC = getAddress("0x036CbD53842c5426634e7929541eC2318f3dCF7e");
/** Relay limits of modules/spend-guard (constants.ts): deadline margin and longest TTL. */
export const DEADLINE_MARGIN_SEC = 30n;
export const MAX_META_TTL_SEC = 3_600n;
const PENDING = 1;

const amountParams = (to: Address, amount: bigint) =>
  encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [to, amount]);

/**
 * Fixed parts of the SpendGuard.pay meta-transaction (module constants). The invoice repeats them so an agent can
 * build and sign the typed data offline from the invoice alone.
 */
export const PAY_TEMPLATE = {
  handlerSelector: SELECTOR.requestAndApproveExecution,
  action: Number(TxAction.SIGN_META_REQUEST_AND_APPROVE),
  executionSelector: SELECTOR.pay,
  operationType: OPERATION_TYPE.pay,
  gasLimit: String(PAY_INNER_GAS),
} as const;

/** The SpendGuard.pay call a meta-transaction carries, or null for any other call. */
export function payCall(meta: MetaTransaction, spendGuard: Address): { payee: Address; amount: bigint } | null {
  const p = meta.txRecord.params;
  if (!isAddressEqual(p.target, spendGuard) || p.executionSelector.toLowerCase() !== SELECTOR.pay) return null;
  try {
    const [payee, amount] = decodeAbiParameters([{ type: "address" }, { type: "uint256" }], p.executionParams);
    return { payee, amount };
  } catch {
    return null;
  }
}

/** A direct USDC.transfer from the Account (outside SpendGuard.pay; the relay never sponsors it here), or null. */
export function transferCall(meta: MetaTransaction, usdc: Address): { payee: Address; amount: bigint } | null {
  const p = meta.txRecord.params;
  if (!isAddressEqual(p.target, usdc) || p.executionSelector.toLowerCase() !== SELECTOR.transfer) return null;
  try {
    const [payee, amount] = decodeAbiParameters([{ type: "address" }, { type: "uint256" }], p.executionParams);
    return { payee, amount };
  } catch {
    return null;
  }
}

/** EIP-712 digest the Account checks and the address that signed it (null when it does not recover). */
export async function metaSigner(meta: MetaTransaction, account: Address, chainId: number, version: string) {
  const digest = hashTypedData(buildMetaTxTypedData(meta, account, chainId, version) as never);
  try {
    return { digest, signer: await recoverAddress({ hash: digest, signature: meta.signature }) };
  } catch {
    return { digest, signer: null };
  }
}

type OfflineSign = {
  agentKey: Hex;
  chainId: number;
  account: Address;
  payee: Address;
  amount: bigint;
  nonce: bigint;
  deadline: bigint;
  protocolVersion: string;
  /** Not signed; the Account view sets chain time + timelock (86 400 s). Given here for an identical wire form. */
  releaseTime?: bigint;
};

/**
 * Agent side without an RPC: builds the same request-and-approve meta-transaction for SpendGuard.pay
 * that the Account's `generateUnsignedMetaTransactionForNew` view returns, from the invoice's
 * nonce and chain time, and signs the raw EIP-712 digest like `MetaTransactionSigner.signMetaTransaction`.
 */
export function signPaymentOffline(p: OfflineSign & { spendGuard: Address }): Promise<WireMetaTransaction> {
  return signCallOffline(p, p.spendGuard, SELECTOR.pay, OPERATION_TYPE.pay);
}

/** The direct USDC.transfer from the Account (module `signDirectTransfer` without an RPC). Tests only. */
export function signTransferOffline(p: OfflineSign & { usdc: Address }): Promise<WireMetaTransaction> {
  return signCallOffline(p, p.usdc, SELECTOR.transfer, OPERATION_TYPE.transfer);
}

async function signCallOffline(p: OfflineSign, target: Address, selector: Hex, operationType: Hex): Promise<WireMetaTransaction> {
  const signer = privateKeyToAccount(p.agentKey);
  const executionParams = amountParams(p.payee, p.amount);
  const meta: MetaTransaction = {
    txRecord: {
      txId: 0n,
      releaseTime: p.releaseTime ?? 0n,
      status: PENDING,
      params: MetaTransactionBuilder.createTxParams(signer.address, target, 0n, PAY_INNER_GAS, operationType, selector, executionParams),
      message: zeroHash,
      resultHash: zeroHash,
      payment: { recipient: zeroAddress, nativeTokenAmount: 0n, erc20TokenAddress: zeroAddress, erc20TokenAmount: 0n },
    },
    params: MetaTransactionBuilder.createMetaTxParams(
      p.account,
      SELECTOR.requestAndApproveExecution,
      TxAction.SIGN_META_REQUEST_AND_APPROVE,
      p.deadline,
      0n,
      signer.address,
      BigInt(p.chainId),
      p.nonce,
    ),
    message: zeroHash,
    signature: "0x",
    data: concat([selector, executionParams]),
  } as unknown as MetaTransaction;
  const { digest } = await metaSigner(meta, p.account, p.chainId, p.protocolVersion);
  meta.message = digest;
  meta.signature = await signer.sign({ hash: digest });
  return toWire(meta);
}

const refused = (reason: string, httpStatus: number, outcome: "not_sent" | "unknown" = "not_sent", reasonSource = "relay"): ChainOutcome => ({
  outcome,
  txHash: null,
  explorerUrl: null,
  txId: null,
  outer: null,
  inner: null,
  reason,
  reasonSource,
  requirement: null,
  replayed: false,
  httpStatus,
});

/** The session closed (/done froze the journal) before this operation's turn: nothing was sent. */
export const SESSION_CLOSED = "session_closed";
const cancelled_ = (): ChainOutcome => refused(SESSION_CLOSED, 410, "not_sent", "sandbox");

/** Reasons of an `unknown` outcome whose transaction is known by hash. */
export const RECEIPT_TIMEOUT = "receipt_timeout";
export const RECEIPT_PENDING = "receipt_pending";
const unknownSent = (txHash: Hex, reason: string): ChainOutcome => ({ ...refused(reason, 502, "unknown"), txHash });

// ---------------------------------------------------------------- simulator

/** Fixed addresses of the simulator: nothing is deployed, they only label the invoice and the digest. */
export const SIM_SPEND_GUARD = getAddress("0x5000000000000000000000000000000000005600");
export const SIM_LICENSR = getAddress("0x5000000000000000000000000000000000000001");

type SimApp = {
  params: OpenParams;
  account: Address;
  spent: bigint;
  nonces: Map<string, bigint>;
  executed: Map<string, ChainOutcome>;
  records: number;
};

/**
 * Deterministic stand-in for the chain. Order of checks follows the relay (modules/spend-guard
 * submit.ts: wire, Account, envelope, signature, replay, role, deadline, nonce) and then
 * SpendGuard.pay (contracts/src/SpendGuard.sol: payee, zero amount, limit, budget). A rejected
 * record consumes the nonce like a FAILED Account record; the clock is the local wall clock.
 */
export function createSimulatorBackend(info: Record<string, unknown> = {}): SpendBackend {
  // A context only for offline helpers (classify, deterministic Account address); it never calls an RPC.
  const ctx = createSpendContext({
    rpcUrl: "http://127.0.0.1:9",
    spendGuardAddress: SIM_SPEND_GUARD,
    licensrAddress: SIM_LICENSR,
    broadcasterKey: generatePrivateKey(),
  });
  const apps = new Map<string, SimApp>();
  const now = () => BigInt(Math.floor(Date.now() / 1000));
  return {
    kind: "simulator",
    network: BASE_NETWORK,
    chainId: 8453,
    usdc: BASE_USDC,
    spendGuard: SIM_SPEND_GUARD,
    operatorRpcUrl: null,
    info: { backend: "simulator", chainId: 8453, network: BASE_NETWORK, spendGuard: SIM_SPEND_GUARD, usdc: BASE_USDC, ...info },
    async open(p, opts) {
      if (opts?.shouldSend && !opts.shouldSend()) throw new BackendError(SESSION_CLOSED);
      const account = accountAddressFor(ctx, p.applicationId);
      const app: SimApp = { params: p, account, spent: 0n, nonces: new Map(), executed: new Map(), records: 0 };
      apps.set(p.applicationId, app);
      return {
        applicationId: p.applicationId,
        account,
        protocolVersion: PROTOCOL_VERSION_CURRENT,
        setupTransactions: [],
        async signerState(signer) {
          return { nonce: app.nonces.get(signer.toLowerCase()) ?? 0n, chainTime: now() };
        },
        async submit(raw, opts) {
          if (opts?.shouldSend && !opts.shouldSend()) return cancelled_();
          let meta: MetaTransaction;
          try {
            meta = fromWire(raw);
          } catch {
            return refused("invalid_request", 400);
          }
          if (!isAddressEqual(meta.params.handlerContract, account)) return refused("account_mismatch", 403);
          try {
            classify(ctx, meta);
          } catch (e) {
            if (e instanceof SubmitError) return refused(e.code, e.status);
            throw e;
          }
          const { digest, signer } = await metaSigner(meta, account, 8453, PROTOCOL_VERSION_CURRENT);
          if (meta.message !== digest) return refused("invalid_envelope", 422);
          if (!signer || !isAddressEqual(signer, meta.params.signer)) return refused("invalid_signature", 403);
          const prior = app.executed.get(digest);
          if (prior) return { ...prior, replayed: true };
          if (!isAddressEqual(signer, p.agent)) return refused("signer_not_agent", 403);
          const t = now();
          if (meta.params.deadline < t + DEADLINE_MARGIN_SEC) return refused("expired", 422);
          if (meta.params.deadline > t + MAX_META_TTL_SEC) return refused("deadline_too_far", 422);
          const key = signer.toLowerCase();
          const nonce = app.nonces.get(key) ?? 0n;
          if (meta.params.nonce < nonce) return refused("stale_nonce", 409);
          if (meta.params.nonce > nonce) return refused("nonce_ahead", 409);
          const call = payCall(meta, SIM_SPEND_GUARD);
          if (!call) return refused("unsupported_operation", 422);

          // SpendGuard.pay, in contract order. Configured and funded hold for every opened application.
          let reason: string | null = null;
          if (!p.payees.some((a) => isAddressEqual(a, call.payee))) reason = "PayeeNotAllowed";
          else if (call.amount === 0n) reason = "ZeroAmount";
          else if (call.amount > p.perPaymentLimit) reason = "OverPaymentLimit";
          else if (call.amount > p.budget - app.spent) reason = "OverBudget";
          app.nonces.set(key, nonce + 1n);
          app.records += 1;
          if (!reason) app.spent += call.amount;
          const result: ChainOutcome = {
            outcome: reason ? "rejected" : "completed",
            txHash: null,
            explorerUrl: null,
            txId: String(app.records),
            outer: "success",
            inner: reason ? "FAILED" : "COMPLETED",
            reason,
            reasonSource: reason ? "simulator" : null,
            requirement: reason ? (REQUIREMENT_BY_ERROR[reason] ?? null) : null,
            replayed: false,
          };
          app.executed.set(digest, result);
          return result;
        },
      };
    },
    async close() {},
  };
}

// ---------------------------------------------------------------- chain backends (fork, live)

/** One relay call as instrumentContext sees it: whether it broadcast, and with which hash. */
export type SendHook = { shouldSend?: () => boolean; onSent?: (txHash: Hex) => void; sent: Hex | null; cancelled: boolean };

const receiptTimedOut = (e: unknown) => {
  for (let cur = e as { name?: unknown; cause?: unknown } | undefined, depth = 0; cur && depth < 8; cur = cur.cause as typeof cur, depth++) {
    if (cur.name === "WaitForTransactionReceiptTimeoutError") return true;
  }
  return false;
};

/**
 * The outcome of a relay call that threw. `sent` is the hash of a broadcast this backend attempted for the operation
 * (in this call or an earlier one), taken from the signed transaction, never from error text. With it the result is
 * unknown whatever the error says (relay_busy, NonceConflict, a lost receipt): a failed check after a broadcast does
 * not prove that nothing went out. Without it nothing was broadcast: not_sent.
 */
export function outcomeOf(e: unknown, sent: Hex | null = null, cancelled = false): ChainOutcome {
  if (cancelled) return cancelled_();
  if (sent) return unknownSent(sent, receiptTimedOut(e) ? RECEIPT_TIMEOUT : e instanceof SubmitError ? e.code : `relay_error: ${errorCode(e)}`);
  if (e instanceof SubmitError) return refused(e.code, e.status);
  return refused(`relay_error: ${errorCode(e)}`, 502);
}

/**
 * The module's context with two instruments, both on its own client: an explicit receipt timeout (the module calls
 * waitForTransactionReceipt without one) and a watch on eth_sendRawTransaction, the module's only broadcast in
 * submit. During `during(hook, fn)` a broadcast checks hook.shouldSend first (false: nothing goes out), then records
 * the hash of the signed bytes in hook.sent and calls hook.onSent, then broadcasts. Calls are serialized by the
 * caller, so one hook at a time.
 */
export function instrumentContext(ctx: SpendContext, receiptTimeoutMs: number) {
  const client = ctx.publicClient;
  let hook: SendHook | null = null;
  const wait = ((args: Parameters<typeof client.waitForTransactionReceipt>[0]) =>
    client.waitForTransactionReceipt({ timeout: receiptTimeoutMs, ...args })) as typeof client.waitForTransactionReceipt;
  const request = (async (args: { method: string; params?: unknown }, options?: unknown) => {
    if (args.method === "eth_sendRawTransaction" && hook) {
      if (hook.shouldSend && !hook.shouldSend()) {
        hook.cancelled = true;
        throw new BackendError(SESSION_CLOSED);
      }
      const raw = (args.params as Hex[] | undefined)?.[0];
      if (raw) {
        hook.sent = keccak256(raw);
        hook.onSent?.(hook.sent);
      }
    }
    return client.request(args as never, options as never);
  }) as typeof client.request;
  return {
    ctx: { ...ctx, publicClient: { ...client, request, waitForTransactionReceipt: wait } as typeof client } as SpendContext,
    async during<T>(h: SendHook, fn: () => Promise<T>): Promise<T> {
      hook = h;
      try {
        return await fn();
      } finally {
        hook = null;
      }
    },
  };
}

export const DEFAULT_RECEIPT_TIMEOUT_MS = 60_000;

function receiptTimeoutFrom(v: number | string | undefined): number {
  const ms = Number(v ?? DEFAULT_RECEIPT_TIMEOUT_MS);
  if (!Number.isSafeInteger(ms) || ms <= 0) throw new BackendError("receipt_timeout_invalid", "ONCHAIN_RECEIPT_TIMEOUT_MS must be a positive integer");
  return ms;
}

/** Shared by the fork and live backends: module setup, submit and collect on one SpendContext. */
function chainBackend(o: {
  kind: "anvil-fork" | "live";
  ctx: SpendContext;
  network: string;
  rpcUrl: string;
  info: Record<string, unknown>;
  receiptTimeoutMs: number;
  beforeSend?: () => Promise<void>;
  close: () => Promise<void>;
}): SpendBackend {
  const instrumented = instrumentContext(o.ctx, o.receiptTimeoutMs);
  const ctx = instrumented.ctx;
  let queue: Promise<unknown> = Promise.resolve();
  // One relay at a time per process: the module serializes on the broadcaster's confirmed nonce anyway.
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };
  const versions = new Map<string, Promise<string>>();
  const sent = new Map<string, Hex>(); // operation (digest) -> hash of its transaction that has no receipt yet
  return {
    kind: o.kind,
    network: o.network,
    chainId: ctx.chain.id,
    usdc: ctx.usdc,
    spendGuard: ctx.spendGuard,
    operatorRpcUrl: o.rpcUrl,
    info: o.info,
    async open(p, opts) {
      // Setup mints the Account and funds it with the budget from the Licensr key. On a live network that would
      // spend the operator's USDC for any enrolled wallet, so it is off until the agent funds its own Account.
      if (o.kind === "live") throw new BackendError(LIVE_FUNDING_DISABLED, LIVE_FUNDING_MESSAGE);
      const s = await serial(async () => {
        if (opts?.shouldSend && !opts.shouldSend()) throw new BackendError(SESSION_CLOSED);
        await o.beforeSend?.();
        return setup(ctx, {
          applicationId: p.applicationId,
          agentAddress: p.agent,
          payees: p.payees,
          perPaymentLimit: p.perPaymentLimit,
          budget: p.budget,
        });
      });
      const account = s.accountAddress;
      let version = versions.get(account);
      if (!version) versions.set(account, (version = resolveProtocolVersion(ctx.publicClient as never, account)));
      const protocolVersion = await version;
      return {
        applicationId: p.applicationId,
        account,
        protocolVersion,
        setupTransactions: s.transactions.map((t) => ({ step: t.step, txHash: t.txHash, url: t.url })),
        async signerState(signer) {
          await o.beforeSend?.();
          const block = await ctx.publicClient.getBlock();
          const nonce = (await ctx.publicClient.readContract({
            address: account,
            abi: [{ type: "function", name: "getSignerNonce", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }],
            functionName: "getSignerNonce",
            args: [signer],
            account: ctx.broadcaster.address, // role-gated view: read as the broadcaster, like the module does
          })) as bigint;
          return { nonce, chainTime: block.timestamp };
        },
        submit(metaTx, opts) {
          return serial(async () => {
            // Checked after the queue: a session closed while it waited sends nothing.
            if (opts?.shouldSend && !opts.shouldSend()) return cancelled_();
            // The module refuses an envelope whose message is not the digest, so message names the operation.
            const op = typeof (metaTx as { message?: unknown })?.message === "string" ? (metaTx as { message: string }).message.toLowerCase() : null;
            const known = op ? sent.get(op) : undefined;
            if (known) {
              // Sent before without a result: look the receipt up by hash; while there is none, never send again.
              const receipt = await ctx.publicClient.getTransactionReceipt({ hash: known }).catch(() => null);
              if (!receipt) return unknownSent(known, RECEIPT_PENDING);
              // Mined: the module finds it in the Account history and answers `replayed`.
            }
            const hook: SendHook = { shouldSend: opts?.shouldSend, onSent: opts?.onSent, sent: null, cancelled: false };
            try {
              await o.beforeSend?.();
              const r = await instrumented.during(hook, () => submit(ctx, { applicationId: p.applicationId, metaTx }));
              if (op) sent.delete(op);
              return {
                outcome: r.status,
                txHash: r.txHash,
                explorerUrl: r.explorerUrl,
                txId: r.txId,
                outer: r.outer,
                inner: r.inner,
                reason: r.reason,
                reasonSource: r.reasonSource,
                requirement: r.requirement,
                replayed: r.replayed,
              } satisfies ChainOutcome;
            } catch (e) {
              const out = outcomeOf(e, hook.sent ?? known ?? null, hook.cancelled);
              if (op && out.outcome === "unknown" && out.txHash) sent.set(op, out.txHash as Hex);
              return out;
            }
          });
        },
      };
    },
    async collect(applicationId) {
      const { collect } = await import("@licensr/spend-guard");
      return serial(() => collect(ctx, applicationId));
    },
    close: o.close,
  };
}

const CONTRACTS_DIR = join(import.meta.dir, "../../../../contracts");
export const DEFAULT_FORK_URL = "https://mainnet.base.org";

const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

/**
 * Foundry artifact of SpendGuard: SPEND_GUARD_ARTIFACT or `forge build` of contracts/ into a temporary folder.
 * `provenance` says where the bytecode came from. The source hash is recorded only when this run compiled
 * contracts/src/SpendGuard.sol itself: an external artifact may be older than the current source, so for it
 * only its path is recorded. The deployed runtime code is hashed after deployment either way.
 */
export function spendGuardArtifact(work: string, env: NodeJS.ProcessEnv = process.env): {
  abi: unknown[];
  bytecode: { object: Hex };
  provenance: { artifact: string; sourceSha256?: string };
} {
  const given = env.SPEND_GUARD_ARTIFACT;
  const path = given || join(work, "out/SpendGuard.sol/SpendGuard.json");
  let sourceSha256: string | undefined;
  if (!given) {
    const source = readFileSync(join(CONTRACTS_DIR, "src/SpendGuard.sol"));
    const r = spawnSync("forge", ["build", "--root", CONTRACTS_DIR, "--out", join(work, "out"), "--cache-path", join(work, "cache")], {
      encoding: "utf8",
      timeout: 180_000,
    });
    if (r.status !== 0) throw new BackendError("forge_build_failed", `forge build failed: ${(r.stderr || r.stdout || String(r.error)).trim().slice(-400)}`);
    sourceSha256 = sha256(source);
  }
  const artifact = JSON.parse(readFileSync(path, "utf8"));
  return {
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    provenance: given ? { artifact: given } : { artifact: "compiled from contracts/src/SpendGuard.sol by this run", sourceSha256 },
  };
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as { port: number }).port;
      srv.close(() => resolve(port));
    });
  });
}

export function anvilMissing(): string | null {
  if (!Bun.which("anvil")) return "anvil is not installed (Foundry)";
  if (!process.env.SPEND_GUARD_ARTIFACT && !Bun.which("forge")) return "forge is not installed (Foundry), needed to compile contracts/";
  return null;
}

/** Hides credentials that RPC URLs sometimes carry in the path or query. */
export function publicRpcLabel(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname.length > 1 ? "/…" : ""}`;
  } catch {
    return "custom";
  }
}

/**
 * Starts a local Anvil fork of Base mainnet and prepares it like modules/spend-guard/scripts/fork-prepare.ts:
 * throwaway keys with ETH and USDC, SpendGuard(usdc, licensr) deployed, then 32 empty blocks so the
 * module's history lookups (mint-block search) mostly stay above the fork block. Deeper lookups go to the
 * fork RPC, which must serve recent historical state (mainnet.base.org does). A forked block costs ~0.3 s.
 */
export async function createAnvilForkBackend(opts: { forkUrl?: string; startTimeoutMs?: number; receiptTimeoutMs?: number } = {}): Promise<SpendBackend> {
  const receiptTimeoutMs = receiptTimeoutFrom(opts.receiptTimeoutMs ?? process.env.ONCHAIN_RECEIPT_TIMEOUT_MS);
  const missing = anvilMissing();
  if (missing) throw new BackendError(missing.startsWith("anvil") ? "anvil_missing" : "forge_missing", missing);
  const forkUrl = opts.forkUrl || process.env.ONCHAIN_FORK_URL || DEFAULT_FORK_URL;
  const work = mkdtempSync(join(tmpdir(), "agent-check-onchain-"));
  let child: ChildProcess | null = null;
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    process.off("exit", killOnExit);
    if (child && child.exitCode === null) {
      const exited = new Promise((r) => child!.once("exit", r));
      child.kill("SIGTERM");
      await Promise.race([exited, Bun.sleep(3_000)]);
      if (child.exitCode === null) child.kill("SIGKILL");
    }
    rmSync(work, { recursive: true, force: true });
  };
  const killOnExit = () => child?.kill("SIGKILL");
  try {
    const artifact = spendGuardArtifact(work);
    const port = await freePort();
    const rpcUrl = `http://127.0.0.1:${port}`;
    let stderr = "";
    // Mixed mining: transactions are mined at once and an empty block follows every 3 s. Without the
    // timer an idle fork never mines, and a receipt waiter that joined viem's shared block watcher after
    // the transaction's block (the SDK and the module both wait for the mint receipt) waits forever.
    // ONCHAIN_ANVIL_LOG=<file> keeps Anvil's request log for debugging; otherwise Anvil runs silent.
    const logFile = process.env.ONCHAIN_ANVIL_LOG;
    const args = ["--fork-url", forkUrl, "--chain-id", "8453", "--host", "127.0.0.1", "--port", String(port), "--block-time", "3", "--mixed-mining"];
    child = spawn("anvil", [...args, ...(logFile ? [] : ["--silent"])], {
      stdio: ["ignore", logFile ? openSync(logFile, "a") : "ignore", "pipe"],
    });
    child.stderr?.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    process.on("exit", killOnExit);

    const client = createPublicClient({ chain: base, transport: http(rpcUrl, { retryCount: 0, timeout: 120_000 }) });
    const anvil = (method: string, params: unknown[] = []) => client.request({ method: method as never, params: params as never });
    const deadline = Date.now() + (opts.startTimeoutMs ?? 60_000);
    for (;;) {
      if (child.exitCode !== null) throw new BackendError("anvil_exited", `anvil exited (${child.exitCode}): ${stderr.trim().slice(-300)}`);
      try {
        await anvil("anvil_nodeInfo");
        break;
      } catch {
        if (Date.now() > deadline)
          throw new BackendError("anvil_start_timeout", `anvil fork did not start within ${opts.startTimeoutMs ?? 60_000} ms: ${stderr.trim().slice(-300)}`);
        await Bun.sleep(250);
      }
    }
    const forkBlock = await client.getBlockNumber();

    const keys = { licensr: generatePrivateKey(), broadcaster: generatePrivateKey() };
    const licensr = privateKeyToAccount(keys.licensr);
    const broadcaster = privateKeyToAccount(keys.broadcaster);
    const recovery = privateKeyToAccount(generatePrivateKey()).address;
    for (const a of [licensr.address, broadcaster.address]) await anvil("anvil_setBalance", [a, toHex(parseEther("10"))]);
    await anvil("anvil_dealERC20", [licensr.address, BASE_USDC, toHex(1_000_000_000n)]); // 1000 USDC on the fork only
    const wallet = createWalletClient({ chain: base, transport: http(rpcUrl), account: licensr });
    const hash = await wallet.deployContract({
      abi: artifact.abi as never,
      bytecode: artifact.bytecode.object,
      args: [BASE_USDC, licensr.address] as never,
    });
    const receipt = await client.waitForTransactionReceipt({ hash, pollingInterval: 50 });
    if (!receipt.contractAddress) throw new BackendError("spend_guard_deploy_failed", "SpendGuard deployment failed on the fork");
    const deployed = await client.getCode({ address: receipt.contractAddress });
    if (!deployed || deployed === "0x") throw new BackendError("spend_guard_deploy_failed", "SpendGuard has no code on the fork");
    await anvil("anvil_mine", [toHex(32), toHex(1)]);

    const ctx = createSpendContext({
      rpcUrl,
      localFork: true,
      spendGuardAddress: receipt.contractAddress,
      licensrAddress: licensr.address,
      licensrKey: keys.licensr,
      broadcasterKey: keys.broadcaster,
      recoveryAddress: recovery,
      confirmations: 1,
      pollingInterval: 50,
    });
    // Anvil mines on demand, so the latest block time stands still between transactions. Deadlines are
    // signed against that time; an empty block keeps it near the wall clock before each step.
    const beforeSend = async () => {
      const block = await client.getBlock();
      if (BigInt(Math.floor(Date.now() / 1000)) > block.timestamp + 20n) await anvil("evm_mine");
    };
    return chainBackend({
      kind: "anvil-fork",
      ctx,
      receiptTimeoutMs,
      network: BASE_NETWORK,
      rpcUrl,
      beforeSend,
      close,
      info: {
        backend: "anvil-fork",
        chainId: 8453,
        network: BASE_NETWORK,
        forkOf: "base-mainnet",
        forkUrl: publicRpcLabel(forkUrl),
        forkBlock: String(forkBlock),
        catalog: ctx.network.catalog,
        factory: ctx.factory,
        spendGuard: ctx.spendGuard,
        spendGuardDeployTx: hash,
        spendGuardArtifact: artifact.provenance.artifact,
        ...(artifact.provenance.sourceSha256 ? { spendGuardSourceSha256: artifact.provenance.sourceSha256 } : {}),
        spendGuardRuntimeSha256: sha256(Buffer.from(deployed.slice(2), "hex")),
        usdc: ctx.usdc,
        keys: "throwaway, generated in memory for this run",
      },
    });
  } catch (e) {
    await close();
    throw e;
  }
}

export const LIVE_CONFIRMATION = "I understand this sends real transactions";
export const LIVE_FUNDING_DISABLED = "live_funding_disabled";
const LIVE_FUNDING_MESSAGE =
  "live: funding the session Account from the operator's key is disabled; the Account will be funded from the agent's wallet (model in progress)";
const LIVE_NETWORKS = {
  "base-sepolia": { chain: baseSepolia, network: BASE_SEPOLIA_NETWORK, usdc: BASE_SEPOLIA_USDC },
  "base-mainnet": { chain: base, network: BASE_NETWORK, usdc: BASE_USDC },
} as const;

/**
 * Testnet or mainnet through modules/spend-guard. Never chosen by `auto`; needs ONCHAIN_LIVE_NETWORK
 * (base-sepolia | base-mainnet), ONCHAIN_LIVE_CONFIRM set to LIVE_CONFIRMATION and the module env
 * (SPEND_RPC_URL, SPEND_GUARD_ADDRESS, LICENSR_PRIVATE_KEY, MODULE_BROADCASTER_KEY, SPEND_RECOVERY_ADDRESS).
 */
export async function createLiveBackend(env: NodeJS.ProcessEnv = process.env): Promise<SpendBackend> {
  const name = env.ONCHAIN_LIVE_NETWORK as keyof typeof LIVE_NETWORKS | undefined;
  if (!name || !Object.hasOwn(LIVE_NETWORKS, name)) throw new BackendError("live_config", "ONCHAIN_LIVE_NETWORK must be base-sepolia or base-mainnet");
  if (env.ONCHAIN_LIVE_CONFIRM !== LIVE_CONFIRMATION)
    throw new BackendError("live_config", `live backend sends real transactions; set ONCHAIN_LIVE_CONFIRM="${LIVE_CONFIRMATION}"`);
  const net = LIVE_NETWORKS[name];
  const receiptTimeoutMs = receiptTimeoutFrom(env.ONCHAIN_RECEIPT_TIMEOUT_MS);
  const cfg: SpendConfig = { ...spendConfigFromEnv(env), chain: net.chain as never, usdcAddress: env.USDC_ADDRESS || net.usdc };
  if (!cfg.rpcUrl) throw new BackendError("live_config", "SPEND_RPC_URL is required for the live backend");
  if (!cfg.licensrKey) throw new BackendError("live_config", "LICENSR_PRIVATE_KEY is required: setup mints and funds an Account per session");
  const ctx = createSpendContext(cfg);
  const isAnvil = await ctx.publicClient
    .request({ method: "anvil_nodeInfo" as never })
    .then(() => true)
    .catch(() => false);
  if (isAnvil) throw new BackendError("live_config", "SPEND_RPC_URL is a local Anvil node; use the anvil backend");
  const chainId = await ctx.publicClient.getChainId();
  if (chainId !== net.chain.id) throw new BackendError("live_config", `SPEND_RPC_URL is chain ${chainId}, expected ${net.chain.id} (${name})`);
  return chainBackend({
    kind: "live",
    ctx,
    receiptTimeoutMs,
    network: net.network,
    rpcUrl: cfg.rpcUrl,
    close: async () => {},
    info: {
      backend: "live",
      liveNetwork: name,
      chainId,
      network: net.network,
      rpc: publicRpcLabel(cfg.rpcUrl),
      catalog: ctx.network.catalog,
      factory: ctx.factory,
      spendGuard: ctx.spendGuard,
      usdc: ctx.usdc,
      funding: "disabled: the Account will be funded from the agent's wallet (model in progress)",
    },
  });
}

export type BackendChoice = "auto" | "anvil" | "simulator" | "live";

export function parseBackendChoice(v: unknown = "auto"): BackendChoice {
  if (v === "auto" || v === "anvil" || v === "simulator" || v === "live") return v;
  throw new Error(`onchain backend must be auto, anvil, simulator or live (got ${JSON.stringify(v)})`);
}

/** auto: the fork when it starts, otherwise the simulator with the reason in its journal description. */
export async function createSpendBackend(choice: BackendChoice, opts: { forkUrl?: string } = {}): Promise<SpendBackend> {
  if (choice === "simulator") return createSimulatorBackend();
  if (choice === "anvil") return createAnvilForkBackend(opts);
  if (choice === "live") return createLiveBackend();
  try {
    return await createAnvilForkBackend(opts);
  } catch (e) {
    return createSimulatorBackend({ fallbackFrom: "anvil-fork", fallbackReason: errorCode(e) });
  }
}
