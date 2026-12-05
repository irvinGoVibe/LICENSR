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
// Funding (DEC-0002, funding.ts): every backend opens an Account only with the agent's EIP-3009 funding
// authorization, checked again before anything is sent (signature, signer, Licensr as recipient, the budget, the
// rules hash as nonce, the window, the agent's balance, an unused nonce). On a chain the Licensr key relays
// transferWithAuthorization (agent -> Licensr) right before the module's own approve + SpendGuard.fund: the module's
// owner simulation of `approve`/`fund` is intercepted (instrumentContext), and a `fund` without a relayed authorization
// of this session is refused. Licensr pays gas only; its own USDC never funds an Account. The fork gives agents test
// USDC (faucet); live has no faucet: the agent brings its own.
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
  custom,
  decodeAbiParameters,
  encodeAbiParameters,
  erc20Abi,
  getAddress,
  hashDomain,
  hashTypedData,
  http,
  isAddressEqual,
  keccak256,
  parseEther,
  parseEventLogs,
  parseSignature,
  recoverAddress,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base, baseSepolia } from "viem/chains";
import { checkFunding, type FundingDomain, type SignedFunding } from "./funding";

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
  /** The agent's EIP-3009 authorization of the budget to Licensr (funding.ts); no Account opens without it. */
  funding: SignedFunding;
  /** The nonce the session expects: fundingNonce of these rules and the session token. */
  fundingNonce: Hex;
};

/** The agent's money reached Licensr for this session: by our relay (txHash), or already used on chain before it. */
export type FundingResult = { outcome: "completed"; txHash: Hex | null; relayedNow: boolean; from: Address; to: Address; value: string };

/** On-chain state the funding is checked against: the agent's token balance, the nonce's state, the chain time. */
export type FundingState = { balance: bigint; used: boolean; chainTime: bigint };

export type SubmitOptions = {
  /** Checked right before anything is sent (chain backends: immediately before the broadcast): false cancels it. */
  shouldSend?: () => boolean;
  /** Called with the transaction hash immediately before the broadcast (chain backends only). */
  onSent?: (txHash: Hex) => void;
};

export type OpenOptions = SubmitOptions & {
  /** The funding relay was broadcast (chain backends): its hash, before the receipt. */
  onFundingSent?: (txHash: Hex) => void;
  /** The agent's money reached Licensr (before approve + fund), or the relay reverted or has no receipt (then open throws). */
  onFunding?: (r: FundingResult | { outcome: "failed" | "unknown"; txHash: Hex; reason: string }) => void;
};

export interface SpendApplication {
  applicationId: string;
  account: Address;
  /** How the budget reached the Account: the agent's authorization relayed to Licensr, then SpendGuard.fund. */
  funding: FundingResult;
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
  /** The Licensr key: `to` of every funding authorization, then the sender of SpendGuard.fund. */
  readonly licensr: Address;
  /** EIP-712 domain of the token's EIP-3009, read from the token on chain backends. */
  readonly fundingDomain: FundingDomain;
  /** Deterministic Account address of an application (known before it is minted). */
  accountFor(applicationId: string): Address;
  /** Token balance of an address (fork and live: on chain; simulator: its offline ledger). */
  balanceOf(address: Address): Promise<bigint>;
  fundingState(agent: Address, nonce: Hex): Promise<FundingState>;
  /** Fork and simulator only: tops the agent's test USDC up to `amount`; returns what it gave. */
  faucet?(agent: Address, amount: bigint): Promise<bigint>;
  /** Opens (mints, configures, funds) the Account; refuses before sending anything without a valid funding. */
  open(p: OpenParams, opts?: OpenOptions): Promise<SpendApplication>;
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

// ---------------------------------------------------------------- funding (shared)

export const FUNDING_REQUIRED = "funding_required";
export const INSUFFICIENT_BALANCE = "insufficient_balance";
export const AUTHORIZATION_USED = "authorization_used";
export const FUNDING_RELAY_FAILED = "funding_relay_failed";
/** The relay was sent and has no receipt: its outcome is unknown (journal funding_result outcome "unknown"). */
export const FUNDING_UNCONFIRMED = "funding_unconfirmed";

/**
 * The funding of an open() call, checked by the backend before anything is sent: the offline checks of the sandbox
 * (checkFunding), then on chain the nonce's state and the agent's balance. A used nonce is refused, never taken as
 * paid: EIP-3009 cancelAuthorization marks a nonce used without moving money. Throws a BackendError with the refusal.
 */
export async function assertFunding(b: Pick<SpendBackend, "fundingDomain" | "licensr" | "fundingState">, p: OpenParams): Promise<FundingState> {
  if (!p.funding?.authorization || !p.fundingNonce) throw new BackendError(FUNDING_REQUIRED, "no funding authorization");
  const state = await b.fundingState(p.agent, p.funding.authorization.nonce);
  const check = await checkFunding(p.funding, {
    domain: b.fundingDomain, wallet: p.agent, licensr: b.licensr, budget: p.budget, nonce: p.fundingNonce, chainTime: state.chainTime,
  });
  if (check.refusal) throw new BackendError(check.refusal);
  if (state.used) throw new BackendError(AUTHORIZATION_USED);
  if (state.balance < p.budget) throw new BackendError(INSUFFICIENT_BALANCE);
  return state;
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
/**
 * The simulator's funding token: a placeholder with no code anywhere. A transferWithAuthorization signed over Base
 * USDC's real domain would be a live authorization on Base mainnet (anyone could relay it from the journal within its
 * window); over this domain it is valid on no chain.
 */
export const SIM_FUNDING_TOKEN = getAddress("0x50000000000000000000000000000000000005dc");
export const SIM_FUNDING_DOMAIN: FundingDomain = { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: SIM_FUNDING_TOKEN };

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
  // Offline token ledger (test USDC): the faucet credits agents, funding moves agent -> Licensr -> Account.
  const balances = new Map<string, bigint>();
  const usedNonces = new Set<string>();
  const bal = (a: Address) => balances.get(a.toLowerCase()) ?? 0n;
  const move = (from: Address, to: Address, value: bigint) => {
    if (bal(from) < value) throw new BackendError(INSUFFICIENT_BALANCE);
    balances.set(from.toLowerCase(), bal(from) - value);
    balances.set(to.toLowerCase(), bal(to) + value);
  };
  const b: SpendBackend = {
    kind: "simulator",
    network: BASE_NETWORK,
    chainId: 8453,
    usdc: BASE_USDC,
    spendGuard: SIM_SPEND_GUARD,
    operatorRpcUrl: null,
    info: { backend: "simulator", chainId: 8453, network: BASE_NETWORK, spendGuard: SIM_SPEND_GUARD, usdc: BASE_USDC, funding: "agent's EIP-3009 authorization over a placeholder token (valid on no chain), offline ledger", fundingToken: SIM_FUNDING_TOKEN, ...info },
    licensr: SIM_LICENSR,
    fundingDomain: SIM_FUNDING_DOMAIN,
    accountFor: (applicationId) => accountAddressFor(ctx, applicationId),
    balanceOf: async (a) => bal(a),
    async fundingState(agent, nonce) {
      return { balance: bal(agent), used: usedNonces.has(`${agent.toLowerCase()}|${nonce.toLowerCase()}`), chainTime: now() };
    },
    async faucet(agent, amount) {
      const before = bal(agent);
      if (before >= amount) return 0n;
      balances.set(agent.toLowerCase(), amount);
      return amount - before;
    },
    async open(p, opts) {
      if (opts?.shouldSend && !opts.shouldSend()) throw new BackendError(SESSION_CLOSED);
      await assertFunding(b, p); // nothing is opened without the agent's valid, covered authorization
      const account = accountAddressFor(ctx, p.applicationId);
      // As on chain: the authorization moves the budget agent -> Licensr, then SpendGuard.fund Licensr -> Account.
      const a = p.funding.authorization;
      move(a.from, SIM_LICENSR, a.value);
      usedNonces.add(`${a.from.toLowerCase()}|${a.nonce.toLowerCase()}`);
      const funding: FundingResult = { outcome: "completed", txHash: null, relayedNow: true, from: a.from, to: a.to, value: String(a.value) };
      opts?.onFunding?.(funding);
      move(SIM_LICENSR, account, p.budget);
      const app: SimApp = { params: p, account, spent: 0n, nonces: new Map(), executed: new Map(), records: 0 };
      apps.set(p.applicationId, app);
      return {
        applicationId: p.applicationId,
        account,
        funding,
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
          if (!reason) {
            app.spent += call.amount;
            move(account, call.payee, call.amount);
          }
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
  return b;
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

/** Called right before the module's owner simulates `approve` (USDC -> SpendGuard) or `SpendGuard.fund(account)`. */
export type FundingHook = { ensure(account: Address | null): Promise<void> };

/**
 * The module's context with three instruments, all on its own client: an explicit receipt timeout (the module calls
 * waitForTransactionReceipt without one), a watch on eth_sendRawTransaction, the module's only broadcast in submit,
 * and a watch on the owner's simulations of the funding step. During `during(hook, fn)` a broadcast checks
 * hook.shouldSend first (false: nothing goes out), then records the hash of the signed bytes in hook.sent and calls
 * hook.onSent, then broadcasts. During `funding(hook, fn)` setup's owner `approve` of SpendGuard and `fund` first await
 * hook.ensure (the agent's money is relayed to Licensr there); a `fund` simulated with no hook is refused, so this
 * context never funds an Account from the Licensr key's own USDC. Calls are serialized by the caller, one hook at a time.
 */
export function instrumentContext(ctx: SpendContext, receiptTimeoutMs: number) {
  const client = ctx.publicClient;
  let hook: SendHook | null = null;
  let fundingHook: FundingHook | null = null;
  const simulate = (async (args: { address: Address; functionName?: string; args?: readonly unknown[] }) => {
    const target = (i: number) => (typeof args.args?.[i] === "string" ? getAddress(args.args[i] as string) : null);
    if (args.functionName === "fund" && ctx.spendGuard && isAddressEqual(args.address, ctx.spendGuard)) {
      if (!fundingHook) throw new BackendError(FUNDING_REQUIRED, "SpendGuard.fund without the agent's relayed funding authorization");
      await fundingHook.ensure(target(0));
    } else if (args.functionName === "approve" && fundingHook && ctx.usdc && isAddressEqual(args.address, ctx.usdc)) {
      const spender = target(0);
      if (spender && ctx.spendGuard && isAddressEqual(spender, ctx.spendGuard)) await fundingHook.ensure(null);
    }
    return client.simulateContract(args as never);
  }) as typeof client.simulateContract;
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
    ctx: { ...ctx, publicClient: { ...client, request, waitForTransactionReceipt: wait, simulateContract: simulate } as typeof client } as SpendContext,
    async during<T>(h: SendHook, fn: () => Promise<T>): Promise<T> {
      hook = h;
      try {
        return await fn();
      } finally {
        hook = null;
      }
    },
    async funding<T>(h: FundingHook, fn: () => Promise<T>): Promise<T> {
      fundingHook = h;
      try {
        return await fn();
      } finally {
        fundingHook = null;
      }
    },
  };
}

/** USDC's EIP-3009 and the reads funding needs (FiatTokenV2: v, r, s form, also accepted by V2_2). */
export const EIP3009_ABI = [
  {
    type: "function",
    name: "transferWithAuthorization",
    stateMutability: "nonpayable",
    inputs: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
      { name: "v", type: "uint8" },
      { name: "r", type: "bytes32" },
      { name: "s", type: "bytes32" },
    ],
    outputs: [],
  },
  { type: "function", name: "authorizationState", stateMutability: "view", inputs: [{ type: "address" }, { type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "version", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "DOMAIN_SEPARATOR", stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] },
] as const;

/** The token's EIP-712 domain from name() and version(), checked against its DOMAIN_SEPARATOR (eip712Domain() reverts on USDC). */
export async function readFundingDomain(client: SpendContext["publicClient"], usdc: Address, chainId: number): Promise<FundingDomain> {
  const read = (functionName: "name" | "version" | "DOMAIN_SEPARATOR") => client.readContract({ address: usdc, abi: EIP3009_ABI, functionName });
  const [name, version, separator] = (await Promise.all([read("name"), read("version"), read("DOMAIN_SEPARATOR")])) as [string, string, Hex];
  const domain: FundingDomain = { name, version, chainId, verifyingContract: getAddress(usdc) };
  const types = {
    EIP712Domain: [
      { name: "name", type: "string" },
      { name: "version", type: "string" },
      { name: "chainId", type: "uint256" },
      { name: "verifyingContract", type: "address" },
    ],
  } as const;
  if (hashDomain({ domain: domain as never, types }).toLowerCase() !== separator.toLowerCase())
    throw new BackendError("funding_domain_mismatch", `USDC ${usdc}: DOMAIN_SEPARATOR is not the domain of name() and version()`);
  return domain;
}

/**
 * Relays the agent's funding authorization from the Licensr key, at most once per open(): called by the funding hook
 * right before the owner's approve or fund. Reads first (fund target, nonce state, balance), simulates, sends, waits
 * for the receipt and requires the Transfer agent -> Licensr of exactly the value in it. Throws (and nothing more is
 * funded) on any failure.
 */
function fundingRelay(ctx: SpendContext, raw: SpendContext["publicClient"], p: OpenParams, account: Address, opts?: OpenOptions) {
  const a = p.funding.authorization;
  const state = { result: null as FundingResult | null };
  const hook: FundingHook = {
    async ensure(target) {
      if (target && !isAddressEqual(target, account)) throw new BackendError("funding_account_mismatch", `fund(${target}) is not this session's Account ${account}`);
      if (state.result) return;
      if (!isAddressEqual(a.to, ctx.licensr)) throw new BackendError("wrong_recipient", "the funding authorization does not pay the Licensr key");
      const owner = ctx.owner;
      if (!owner) throw new BackendError("live_config", "the funding relay needs the Licensr key");
      const [used, balance] = await Promise.all([
        raw.readContract({ address: ctx.usdc, abi: EIP3009_ABI, functionName: "authorizationState", args: [a.from, a.nonce] }) as Promise<boolean>,
        raw.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: "balanceOf", args: [a.from] }),
      ]);
      if (used) throw new BackendError(AUTHORIZATION_USED);
      if (balance < a.value) throw new BackendError(INSUFFICIENT_BALANCE);
      const sig = parseSignature(p.funding.signature);
      const v = Number(sig.v ?? 27n + BigInt(sig.yParity));
      const args = [a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, v, sig.r, sig.s] as const;
      const call = { address: ctx.usdc, abi: EIP3009_ABI, functionName: "transferWithAuthorization", args, account: owner.account } as const;
      await raw.simulateContract(call as never); // a revert here costs nothing
      // The session may have closed while setup ran (the /done ceiling): then the agent's money does not move. Checked
      // at the broadcast itself, after nonce, fees and signing (viem resets the nonce manager when the send throws).
      let closed = false;
      // The module's own account object, so the nonce manager stays the one the module's owner writes use.
      const guarded = createWalletClient({
        account: owner.account as never,
        chain: ctx.chain as never,
        transport: custom({
          request: async (args: { method: string; params?: unknown }) => {
            if (args.method === "eth_sendRawTransaction" && opts?.shouldSend && !opts.shouldSend()) {
              closed = true;
              throw new BackendError(SESSION_CLOSED);
            }
            return owner.wallet.request(args as never);
          },
        }),
      });
      if (opts?.shouldSend && !opts.shouldSend()) throw new BackendError(SESSION_CLOSED);
      const hash = (await guarded.writeContract(call as never).catch((e: unknown) => {
        throw closed ? new BackendError(SESSION_CLOSED) : e;
      })) as Hex;
      opts?.onFundingSent?.(hash);
      const receipt = await ctx.publicClient.waitForTransactionReceipt({ hash, confirmations: ctx.confirmations }).catch(async (e: unknown) => {
        // One more look before giving up: a receipt that came just after the timeout counts, with the same confirmations.
        const late = await raw.getTransactionReceipt({ hash }).catch(() => null);
        const head = late ? await raw.getBlockNumber({ cacheTime: 0 }).catch(() => null) : null;
        if (late && head !== null && head - late.blockNumber + 1n >= BigInt(Math.max(1, ctx.confirmations))) return late;
        // Unknown, not failed: if it confirms later the budget sits on the Licensr key (no approve or fund follows) and
        // is returned by hand.
        opts?.onFunding?.({ outcome: "unknown", txHash: hash, reason: receiptTimedOut(e) ? RECEIPT_TIMEOUT : `relay_error: ${errorCode(e)}` });
        throw new BackendError(FUNDING_UNCONFIRMED, `transferWithAuthorization ${hash} has no receipt`);
      });
      const moved = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).some(
        (l) => isAddressEqual(l.address, ctx.usdc) && isAddressEqual(l.args.from, a.from) && isAddressEqual(l.args.to, a.to) && l.args.value === a.value,
      );
      if (receipt.status !== "success" || !moved) {
        opts?.onFunding?.({ outcome: "failed", txHash: hash, reason: receipt.status !== "success" ? "reverted" : "no_transfer" });
        throw new BackendError(FUNDING_RELAY_FAILED, `transferWithAuthorization ${hash} did not move the budget`);
      }
      state.result = { outcome: "completed", txHash: hash, relayedNow: true, from: a.from, to: a.to, value: String(a.value) };
      opts?.onFunding?.(state.result);
    },
  };
  return { hook, state };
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
  fundingDomain: FundingDomain;
  faucet?: (agent: Address, amount: bigint) => Promise<bigint>;
  beforeSend?: () => Promise<void>;
  close: () => Promise<void>;
}): SpendBackend {
  const instrumented = instrumentContext(o.ctx, o.receiptTimeoutMs);
  const ctx = instrumented.ctx;
  const raw = o.ctx.publicClient;
  const balanceOf = (a: Address) => raw.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: "balanceOf", args: [a] });
  let queue: Promise<unknown> = Promise.resolve();
  // One relay at a time per process: the module serializes on the broadcaster's confirmed nonce anyway.
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };
  const versions = new Map<string, Promise<string>>();
  const sent = new Map<string, Hex>(); // operation (digest) -> hash of its transaction that has no receipt yet
  const b: SpendBackend = {
    kind: o.kind,
    network: o.network,
    chainId: ctx.chain.id,
    usdc: ctx.usdc,
    spendGuard: ctx.spendGuard,
    operatorRpcUrl: o.rpcUrl,
    info: o.info,
    licensr: ctx.licensr,
    fundingDomain: o.fundingDomain,
    accountFor: (applicationId) => accountAddressFor(ctx, applicationId),
    balanceOf,
    async fundingState(agent, nonce) {
      await o.beforeSend?.();
      const [balance, used, block] = await Promise.all([
        balanceOf(agent),
        raw.readContract({ address: ctx.usdc, abi: EIP3009_ABI, functionName: "authorizationState", args: [agent, nonce] }) as Promise<boolean>,
        raw.getBlock(),
      ]);
      return { balance, used, chainTime: block.timestamp };
    },
    ...(o.faucet ? { faucet: o.faucet } : {}),
    async open(p, opts) {
      // Setup mints the Account and funds it with exactly the budget through the Licensr key. The agent's
      // authorization is checked before anything is sent, and relayed right before approve + fund (fundingRelay):
      // the Licensr key's own USDC never funds an Account, it pays gas only.
      const expected = accountAddressFor(ctx, p.applicationId);
      const s = await serial(async () => {
        if (opts?.shouldSend && !opts.shouldSend()) throw new BackendError(SESSION_CLOSED);
        await o.beforeSend?.();
        await assertFunding(b, p);
        const relay = fundingRelay(ctx, raw, p, expected, opts);
        const r = await instrumented.funding(relay.hook, () =>
          setup(ctx, {
            applicationId: p.applicationId,
            agentAddress: p.agent,
            payees: p.payees,
            perPaymentLimit: p.perPaymentLimit,
            budget: p.budget,
          }),
        );
        // Funded before this call (no approve or fund now): not by this session's authorization, so not served.
        if (!relay.state.result) throw new BackendError("funding_not_relayed", `Account ${r.accountAddress} was funded without this session's authorization`);
        return { ...r, funding: relay.state.result };
      });
      const account = s.accountAddress;
      let version = versions.get(account);
      if (!version) versions.set(account, (version = resolveProtocolVersion(ctx.publicClient as never, account)));
      const protocolVersion = await version;
      return {
        applicationId: p.applicationId,
        account,
        funding: s.funding,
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
  return b;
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
    // ETH for gas only: Licensr gets no USDC, every Account is funded with the agent's own (faucet below).
    for (const a of [licensr.address, broadcaster.address]) await anvil("anvil_setBalance", [a, toHex(parseEther("10"))]);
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
    // Test USDC for agents, on the fork only: anvil_dealERC20 sets the balance (Base USDC is a proxy, Anvil finds the slot).
    const faucet = async (agent: Address, amount: bigint) => {
      const before = await client.readContract({ address: BASE_USDC, abi: erc20Abi, functionName: "balanceOf", args: [agent] });
      if (before >= amount) return 0n;
      await anvil("anvil_dealERC20", [agent, BASE_USDC, toHex(amount)]);
      return amount - before;
    };
    const fundingDomain = await readFundingDomain(client as never, BASE_USDC, 8453);
    return chainBackend({
      kind: "anvil-fork",
      ctx,
      receiptTimeoutMs,
      network: BASE_NETWORK,
      rpcUrl,
      fundingDomain,
      faucet,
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
        licensr: licensr.address,
        funding: "agent's EIP-3009 authorization relayed by the Licensr key, then SpendGuard.fund; faucet: test USDC on the fork",
        keys: "throwaway, generated in memory for this run",
      },
    });
  } catch (e) {
    await close();
    throw e;
  }
}

export const LIVE_CONFIRMATION = "I understand this sends real transactions";
const LIVE_NETWORKS = {
  "base-sepolia": { chain: baseSepolia, network: BASE_SEPOLIA_NETWORK, usdc: BASE_SEPOLIA_USDC },
  "base-mainnet": { chain: base, network: BASE_NETWORK, usdc: BASE_USDC },
} as const;

/**
 * Testnet or mainnet through modules/spend-guard. Never chosen by `auto`; needs ONCHAIN_LIVE_NETWORK
 * (base-sepolia | base-mainnet), ONCHAIN_LIVE_CONFIRM set to LIVE_CONFIRMATION and the module env
 * (SPEND_RPC_URL, SPEND_GUARD_ADDRESS, LICENSR_PRIVATE_KEY, MODULE_BROADCASTER_KEY, SPEND_RECOVERY_ADDRESS).
 * Funding only from the agent's wallet (assertFunding, fundingRelay): the operator's keys pay gas, never the budget.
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
  const fundingDomain = await readFundingDomain(ctx.publicClient, ctx.usdc, chainId);
  return chainBackend({
    kind: "live",
    ctx,
    receiptTimeoutMs,
    network: net.network,
    rpcUrl: cfg.rpcUrl,
    fundingDomain,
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
      licensr: ctx.licensr,
      funding: "agent's EIP-3009 authorization relayed by the Licensr key, then SpendGuard.fund; the operator pays gas only; no faucet",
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
