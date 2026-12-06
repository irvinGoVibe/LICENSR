// Where the onchain scenario executes payments. The sandbox only relays the agent's signed
// SpendGuard.pay meta-transaction; the backend decides (STORY-0003 [module-onchain-decision]).
//
//   anvil-fork  local Anvil fork of Base mainnet under its own chain id (FORK_CHAIN_ID 845300001): official
//               Bloxchain factory and Account, Base USDC, SpendGuard compiled from contracts/ and deployed with
//               throwaway keys. modules/spend-guard does setup and submit. No real funds: every key is generated in
//               memory per run. USDC and the Bloxchain/SpendGuard domains take block.chainid, so nothing an agent
//               signs for the fork (its funding authorization, its payments) is valid on Base mainnet.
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
// transferWithAuthorization (agent -> Licensr) right before the module's own approve + SpendGuard.fund (fundingRelay):
// the module's owner simulation of `approve`/`fund` is the trigger, and the guard on the Licensr key's signed
// transactions (instrumentContext) refuses approve of SpendGuard and SpendGuard.fund before they reach the node
// unless this session's relay has its exact receipt, so the Licensr key's own USDC never funds an Account even if
// the module stopped simulating first. The relay's hash comes from its signed bytes and is recorded before the send;
// only the exact receipt counts (a replacement by the key's nonce never does). A failure after the relay gets a
// reconciliation read back from the chain (reconcileFunding: where the budget is, every step's hash and state).
// Licensr pays gas only. The fork gives agents test USDC (faucet); live has no faucet: the agent brings its own.
// The guard covers this process's writes with the Licensr key; another process or tool using the same key is not
// guarded (one key per sandbox process).
//
// Agents never get an RPC from here: everything they sign is in the invoice (onchain.ts). Errors reach the
// journal as a class or code (errorCode), never as text: RPC URLs and node output can carry provider keys.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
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
  spendGuardAbi,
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
  decodeFunctionData,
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
  parseTransaction,
  recoverAddress,
  toEventSelector,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Chain,
  type Hex,
  type TransactionReceipt,
  type Transport,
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
  /** The block the session first read this nonce's state in (it cannot be used earlier): where a search for its use starts. */
  fundingFromBlock?: bigint;
};

/** The agent's money reached Licensr for this session: by our relay (txHash), or already used on chain before it. */
export type FundingResult = { outcome: "completed"; txHash: Hex | null; relayedNow: boolean; from: Address; to: Address; value: string };

/** On-chain state the funding is checked against: the agent's token balance, the nonce's state, the chain time, the block read. */
export type FundingState = { balance: bigint; used: boolean; chainTime: bigint; block: bigint };

/**
 * How a used funding nonce was used (EIP-3009 events of the token): a transfer by the authorization, relayed by anyone
 * (its hash and the Transfer that same authorization made: the log right after its AuthorizationUsed, so a batch of
 * several authorizations in one transaction never mixes them up), a cancellation (no money moved), or not found.
 */
export type AuthorizationUse =
  | { kind: "transfer"; txHash: Hex | null; from: Address | null; to: Address | null; value: string | null }
  | { kind: "canceled"; txHash: Hex | null }
  | { kind: "unknown" };

/**
 * A transaction's state by its exact hash at the reconciliation block: mined (success, reverted), still known to the
 * node or mined only after that block (pending), unknown to the node while the sender's nonce has not passed it
 * (not_found: it may still be mined), unknown to the node and the sender's nonce passed it (dropped: it can never be
 * mined), or a read failed (unreadable: nothing is concluded from it).
 */
export type TxStatus = "success" | "reverted" | "pending" | "not_found" | "dropped" | "unreadable";

/**
 * Where the agent's budget is after an open() past the funding step, read back from the chain at one `block`, with
 * every executed step's hash, nonce and state. Built only from what was read: a failed read is listed in `unread` and
 * never stands for false or not found. `location`: account (SpendGuard.funded true), licensr (the agent's transfer to
 * the Licensr key is confirmed, funded false, every approve and fund sent is mined or dropped, fund never succeeded), agent (the
 * authorization did not move it and can no longer through the relay), in_flight (a relay, approve or fund was sent and has no
 * final outcome yet: it may still move the budget), unknown (any read failed, or the facts disagree). `manualReturn` is
 * true only for licensr: the one case where the budget can go back to the agent without paying it twice (the field
 * keeps its name; the way back is POST /refund, one recorded refund per session). `applicationIdHash`
 * stands for the application id, which carries the session token.
 */
export type FundingReconciliation = {
  applicationIdHash: Hex;
  account: Address;
  agent: Address;
  licensr: Address;
  value: string;
  /** The block every fact was read at: `confirmations` deep below the head when the reconciliation started. */
  block: string | null;
  /** That block's hash, read first and read again last: a different hash (a reorganization) leaves the location unknown. */
  blockHash: Hex | null;
  confirmations: number;
  relay: { txHash: Hex; nonce: number | null; status: TxStatus; moved: boolean | null } | null;
  /** How the agent's nonce was used when the relay is not the transaction that moved the budget. */
  authorization: AuthorizationUse | { kind: "unused" } | { kind: "unreadable" } | null;
  funded: boolean | null;
  accountBalance: string | null;
  location: "account" | "licensr" | "agent" | "in_flight" | "unknown";
  manualReturn: boolean;
  /** The facts the location rests on, in one sentence. */
  basis: string;
  unread: string[];
  steps: { step: string; txHash: Hex; nonce: number | null; from: Address | null; status: TxStatus }[];
  setupError: string | null;
};

/** A transaction a session sent: read back by its hash, sender and nonce. */
export type SentTx = { txHash: Hex } & SentTxInfo;

/** What a funding reconciliation reads of a session's funding: the open() params, or what the session saved of them. */
export type ReconcileParams = { applicationId: string; agent: Address; funding: { authorization: SignedFunding["authorization"] }; fundingFromBlock?: bigint };

/** Where a refund's amount comes from: the Account's balance (SpendGuard.funded true) or the budget the Licensr key holds for good. */
export type RefundSource = "account_balance" | "licensr_budget";

/**
 * What a session's refund is decided on, all from the session: its funding (the open() params or what it saved), its
 * Account, whether its setup finished, what its open() recorded of the funding step (the reconciliation's relay and
 * steps; null when the relay went out and nothing was recorded) and every payment transaction it sent, finished or not:
 * each must be in the block the amount is read at.
 */
export type RefundInput = {
  params: ReconcileParams;
  account: Address;
  setup: "funded" | "failed";
  relay: { sent: Hex | null; sentNonce: number | null; steps: FundingStep[] } | null;
  payments: SentTx[];
};

/**
 * Why no refund is paid now. payment_in_flight, funding_in_flight: a transaction that may still move the money has no
 * final outcome; unread: a read failed; not_settled: the facts disagree or are missing; nothing_to_refund: the budget
 * is with the agent (the funding moved nothing). Each may change: the agent asks again later.
 */
export type RefundRefusal = "payment_in_flight" | "funding_in_flight" | "unread" | "not_settled" | "nothing_to_refund";

export type RefundQuote =
  | { ok: true; block: string | null; amount: bigint; source: RefundSource; basis: string }
  | { ok: false; block: string | null; refusal: RefundRefusal; basis: string };

/**
 * completed: the exact receipt, `confirmations` deep in the chain's own block, carries the transfer Licensr -> recipient
 * of the amount. failed, only on proof that nothing moved: not sent (the node never got the bytes), reverted or without
 * the transfer in such a receipt, or replaced (another transaction of the Licensr key with its nonce, read in that
 * block, and no receipt of its own). unknown: anything else (a failed read included); never sent again.
 */
export type RefundOutcome =
  | { outcome: "completed"; txHash: Hex | null; nonce: number | null; minedIn: string | null }
  | { outcome: "failed"; txHash: Hex | null; nonce: number | null; reason: string }
  | { outcome: "unknown"; txHash: Hex | null; nonce: number | null; reason: string };

export type RefundOptions = {
  /**
   * The refund's hash and Licensr-key nonce from its signed bytes, and the head block read before they existed, before
   * the node gets them (simulator: no hash, before its ledger moves); awaited: if it throws, nothing is sent.
   */
  onSent?: (txHash: Hex | null, nonce: number | null, sentBlock: string | null) => void | Promise<void>;
  /** The session's refund key: the simulator's ledger pays one refund per key; the ceiling holds the amount under it. */
  key?: string;
  /** Where the ceiling's account is kept (the sandbox data root); required by a backend with a ceiling (live). */
  ceiling?: CeilingStore;
};

/** An earlier refund, read again (refundOutcome): its hash, nonce, recipient, amount, the block read before it was sent. */
export type RefundCheck = { txHash: Hex | null; nonce: number | null; to: Address; amount: bigint; sentBlock: string | null; key?: string; ceiling?: CeilingStore };

/** The process-wide ceiling of refunds would be passed (live): nothing is sent. */
export const REFUND_CAP_EXCEEDED = "refund_cap_exceeded";
/** Ceiling of the live backend's refunds per sandbox data folder: 1 USDC in minimal units, also the hard limit (ONCHAIN_LIVE_REFUND_CAP only lowers it). */
export const DEFAULT_LIVE_REFUND_CAP = 1_000_000n;
/** The ceiling's account cannot be read or written: no refund under the ceiling (never a reset to zero). */
export const REFUND_CEILING_UNREADABLE = "refund_ceiling_unreadable";

/**
 * What a backend with a ceiling has paid, and what it holds for refunds sent without a final outcome (by the session's
 * refund key, until a read proves them failed or completed). Kept outside the process (refund-ceiling.json at the
 * sandbox data root), so a restart does not open the ceiling again.
 */
export type CeilingAccount = { paid: bigint; held: Record<string, bigint> };
/** The ceiling's account where it is kept: null when there is none yet; load throws when it is unreadable, save when it cannot be written. */
export interface CeilingStore {
  load(): CeilingAccount | null;
  save(a: CeilingAccount): void;
}

const UNITS = /^\d{1,30}$/;
/** A stored ceiling account ({paid, held} in minimal units as strings); throws on anything else. */
export function parseCeilingAccount(v: unknown): CeilingAccount {
  const o = v as { paid?: unknown; held?: unknown } | null;
  if (!o || typeof o !== "object" || typeof o.paid !== "string" || !UNITS.test(o.paid) || !o.held || typeof o.held !== "object" || Array.isArray(o.held))
    throw new BackendError(REFUND_CEILING_UNREADABLE, "the ceiling's account is not {paid, held} in minimal units");
  const held: Record<string, bigint> = {};
  for (const [k, x] of Object.entries(o.held as Record<string, unknown>)) {
    if (typeof x !== "string" || !UNITS.test(x)) throw new BackendError(REFUND_CEILING_UNREADABLE, `the ceiling's account holds a bad amount for ${k.slice(0, 40)}`);
    held[k] = BigInt(x);
  }
  return { paid: BigInt(o.paid), held };
}
/** The account as it is stored: amounts as strings. */
export const ceilingRecord = (a: CeilingAccount) => ({ paid: String(a.paid), held: Object.fromEntries(Object.entries(a.held).map(([k, x]) => [k, String(x)])) });

/**
 * The refund ceiling of one backend. With a cap, its account lives in the store the caller gives (read before every
 * hold and settle, written before the refund is sent): a restart reads it back, an unreadable or missing store refuses
 * the refund (REFUND_CEILING_UNREADABLE), never counts from zero. Without a cap (fork, simulator), in memory. The reads
 * and writes are synchronous, so a hold and a settle never interleave within the process.
 */
export function refundCeiling(cap: bigint | null) {
  let memory: CeilingAccount = { paid: 0n, held: {} };
  let known: CeilingAccount = memory;
  const sum = (a: CeilingAccount) => Object.values(a.held).reduce((x, y) => x + y, a.paid);
  const load = (store: CeilingStore | undefined): CeilingAccount => {
    if (cap === null) return memory;
    if (!store) throw new BackendError(REFUND_CEILING_UNREADABLE, "a refund under the ceiling needs its account at the sandbox data root; none was given");
    try {
      known = store.load() ?? { paid: 0n, held: {} };
    } catch (e) {
      throw new BackendError(REFUND_CEILING_UNREADABLE, `the refund ceiling's account is unreadable (${errorCode(e)}); no refund until it is fixed`);
    }
    return known;
  };
  const save = (a: CeilingAccount, store: CeilingStore | undefined) => {
    if (cap === null) memory = a;
    else {
      try {
        store!.save(a);
      } catch (e) {
        throw new BackendError(REFUND_CEILING_UNREADABLE, `the refund ceiling's account could not be written (${errorCode(e)})`);
      }
    }
    known = a;
  };
  return {
    /**
     * Holds `amount` under `key` before the refund is sent (replacing the key's earlier hold: the session tries again
     * only after a failure proven, or after its record did not take the result). Throws, nothing held, past the ceiling
     * or when its account cannot be read or written.
     */
    hold(key: string, amount: bigint, store: CeilingStore | undefined) {
      const a = load(store);
      const total = sum(a) - (a.held[key] ?? 0n) + amount;
      if (cap !== null && total > cap) throw new BackendError(REFUND_CAP_EXCEEDED, `refunds would reach ${total}, above the ceiling ${cap}`);
      save({ paid: a.paid, held: { ...a.held, [key]: amount } }, store);
    },
    /**
     * The refund held under `key` settled: completed moves it to paid, failed (proven) frees it, unknown keeps it held.
     * When the account cannot be read or written it stays as it was (held: counted), with the error on stderr.
     */
    settle(key: string, outcome: RefundOutcome["outcome"], store: CeilingStore | undefined) {
      if (outcome === "unknown") return;
      try {
        const a = load(store);
        const amount = a.held[key];
        if (amount === undefined) return;
        const held = { ...a.held };
        delete held[key];
        save({ paid: outcome === "completed" ? a.paid + amount : a.paid, held }, store);
      } catch (e) {
        console.error(`refund ceiling: ${outcome} of a held refund not recorded (${errorCode(e)}); it stays counted`);
      }
    },
    /** Paid and held, as last read or written. */
    total: () => sum(known),
  };
}

export type SubmitOptions = {
  /** Checked right before anything is sent (chain backends: immediately before the broadcast): false cancels it. */
  shouldSend?: () => boolean;
  /**
   * Called with the transaction hash immediately before the broadcast (chain backends only), with its sender and nonce
   * from the same signed bytes: a transaction the node never got is told apart once the sender's nonce passes it.
   */
  onSent?: (txHash: Hex, tx?: SentTxInfo) => void;
};

/** Sender and nonce of a sent transaction, from its signed bytes. */
export type SentTxInfo = { nonce: number | null; from: Address | null };

export type OpenOptions = SubmitOptions & {
  /** The funding relay is about to reach the node (chain backends): the hash of its signed bytes; awaited before the send. */
  onFundingSent?: (txHash: Hex) => void | Promise<void>;
  /** After an open() whose relay went out and that failed, or finished after the session closed: where the budget is. */
  onFundingSettled?: (r: FundingReconciliation) => void;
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
  /**
   * How a used funding nonce was used: a transfer (by whom it was relayed does not matter) or a cancellation, searched
   * from `fromBlock` (the block the session first read the nonce in; default: 2,000 blocks back). The backend keeps no
   * per-nonce state: the session holds the block of its own expected nonce.
   */
  authorizationUse(agent: Address, nonce: Hex, fromBlock?: bigint): Promise<AuthorizationUse>;
  /** Fork and simulator only: tops the agent's test USDC up to `amount`; returns what it gave. */
  faucet?(agent: Address, amount: bigint): Promise<bigint>;
  /** Opens (mints, configures, funds) the Account; refuses before sending anything without a valid funding. */
  open(p: OpenParams, opts?: OpenOptions): Promise<SpendApplication>;
  close(): Promise<void>;
  /** Module `collect` for an application (chain backends only): evidence read back from the chain. */
  collect?(applicationId: string): Promise<unknown>;
  /**
   * How much a session's refund is and where it comes from, read at one block (simulator: its ledger): the Account's
   * USDC balance when SpendGuard.funded reads true and no payment of the session is in flight; the whole budget when
   * the reconciliation finds it on the Licensr key for good; otherwise a refusal that may change (ask again later).
   */
  refundQuote(input: RefundInput): Promise<RefundQuote>;
  /**
   * Pays `amount` USDC from the Licensr key to `to`: the guard lets exactly this transfer out, the hash of its signed
   * bytes goes to opts.onSent before the node gets them, and the exact receipt decides (a replacement never counts). An
   * unknown outcome is not retried. Past the ceiling (refundCap, its account in opts.ceiling) it throws REFUND_CAP_EXCEEDED, nothing sent; an unreadable account REFUND_CEILING_UNREADABLE.
   */
  refund(to: Address, amount: bigint, opts?: RefundOptions): Promise<RefundOutcome>;
  /** An earlier refund's outcome, read again (chain backends: by its hash at a confirmed block; simulator: by key): never sends. */
  refundOutcome?(c: RefundCheck): Promise<RefundOutcome>;
  /** Ceiling of the refunds paid from one sandbox data folder, in minimal units (live: ONCHAIN_LIVE_REFUND_CAP, at most 1 USDC); null without one. */
  readonly refundCap: bigint | null;
  /** What counts against the ceiling, as last read: refunds paid, and sent ones whose outcome is still unknown. */
  refundedTotal(): bigint;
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

/** The funding nonce is used on chain: refused, with how it was used (a transfer by anyone, or a cancellation). */
export class AuthorizationUsedError extends BackendError {
  constructor(readonly use: AuthorizationUse) {
    super(AUTHORIZATION_USED, `the funding authorization's nonce is used (${use.kind})`);
  }
}

/**
 * The funding of an open() call, checked by the backend before anything is sent: the offline checks of the sandbox
 * (checkFunding), then on chain the nonce's state and the agent's balance. A used nonce is refused, never taken as
 * paid: EIP-3009 cancelAuthorization marks a nonce used without moving money. Throws a BackendError with the refusal.
 */
export async function assertFunding(b: Pick<SpendBackend, "fundingDomain" | "licensr" | "fundingState" | "authorizationUse">, p: OpenParams): Promise<FundingState> {
  if (!p.funding?.authorization || !p.fundingNonce) throw new BackendError(FUNDING_REQUIRED, "no funding authorization");
  const state = await b.fundingState(p.agent, p.funding.authorization.nonce);
  const check = await checkFunding(p.funding, {
    domain: b.fundingDomain, wallet: p.agent, licensr: b.licensr, budget: p.budget, nonce: p.fundingNonce, chainTime: state.chainTime,
  });
  if (check.refusal) throw new BackendError(check.refusal);
  if (state.used) throw new AuthorizationUsedError(await b.authorizationUse(p.agent, p.funding.authorization.nonce, p.fundingFromBlock).catch((): AuthorizationUse => ({ kind: "unknown" })));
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
export function createSimulatorBackend(info: Record<string, unknown> = {}, opts: { refundCap?: bigint } = {}): SpendBackend {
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
  const usedNonces = new Map<string, { to: Address; value: bigint }>();
  const bal = (a: Address) => balances.get(a.toLowerCase()) ?? 0n;
  const move = (from: Address, to: Address, value: bigint) => {
    if (bal(from) < value) throw new BackendError(INSUFFICIENT_BALANCE);
    balances.set(from.toLowerCase(), bal(from) - value);
    balances.set(to.toLowerCase(), bal(to) + value);
  };
  const ceiling = refundCeiling(opts.refundCap ?? null);
  const simRefunds = new Map<string, RefundOutcome>(); // session key -> its refund, paid once
  const b: SpendBackend = {
    kind: "simulator",
    refundCap: opts.refundCap ?? null,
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
      return { balance: bal(agent), used: usedNonces.has(`${agent.toLowerCase()}|${nonce.toLowerCase()}`), chainTime: now(), block: 0n };
    },
    async authorizationUse(agent, nonce) {
      const use = usedNonces.get(`${agent.toLowerCase()}|${nonce.toLowerCase()}`);
      return use ? { kind: "transfer", txHash: null, from: agent, to: use.to, value: String(use.value) } : { kind: "unknown" };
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
      usedNonces.set(`${a.from.toLowerCase()}|${a.nonce.toLowerCase()}`, { to: a.to, value: a.value });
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
    // The ledger is the chain here: an opened application is funded, its Account's balance is the refund.
    async refundQuote(input) {
      const app = apps.get(input.params.applicationId);
      if (!app) return { ok: false, block: null, refusal: "nothing_to_refund", basis: "the simulator opened no Account for this session: the budget did not leave the agent" };
      return { ok: true, block: null, amount: bal(app.account), source: "account_balance", basis: `the simulator's ledger: the Account ${app.account} holds ${bal(app.account)}` };
    },
    async refund(to, amount, opts) {
      // One operation of the ledger: the payout and its record under the session's key. A repeat with that key (the
      // session's state file failed to take the result, and the agent asked again) gets that outcome, pays nothing.
      const done = opts?.key ? simRefunds.get(opts.key) : undefined;
      if (done) return done;
      if (amount <= 0n) throw new BackendError("refund_amount_invalid", "a refund moves a positive amount");
      const key = opts?.key ?? `refund-${randomUUID()}`;
      ceiling.hold(key, amount, opts?.ceiling); // past the ceiling or with its account unreadable: throws, nothing moves
      try {
        await opts?.onSent?.(null, null, null); // the session's durable record first, as on chain: if it fails, nothing moves
      } catch (e) {
        ceiling.settle(key, "failed", opts?.ceiling);
        throw e;
      }
      // From the Licensr key's own test USDC (the Account's remainder stays where it is), like the fork's dealt USDC.
      balances.set(SIM_LICENSR.toLowerCase(), bal(SIM_LICENSR) + amount);
      move(SIM_LICENSR, to, amount);
      const out: RefundOutcome = { outcome: "completed", txHash: null, nonce: null, minedIn: null };
      if (opts?.key) simRefunds.set(opts.key, out);
      ceiling.settle(key, "completed", opts?.ceiling);
      return out;
    },
    async refundOutcome(c) {
      const out = (c.key ? simRefunds.get(c.key) : undefined) ?? { outcome: "unknown", txHash: c.txHash, nonce: c.nonce, reason: "the simulator's ledger has no refund under this key" };
      if (c.key) ceiling.settle(c.key, out.outcome, c.ceiling);
      return out;
    },
    refundedTotal: () => ceiling.total(),
    async close() {},
  };
  return b;
}

// ---------------------------------------------------------------- chain backends (fork, live)

/** One relay call as instrumentContext sees it: whether it broadcast, and with which hash. */
export type SendHook = { shouldSend?: () => boolean; onSent?: (txHash: Hex, tx?: SentTxInfo) => void; sent: Hex | null; cancelled: boolean };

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

/** A step of open() the Licensr key (or the module's broadcaster) sent, by the hash of its signed bytes. */
export type FundingStepName = "mint" | "configure" | "relay" | "approve" | "fund" | "owner" | "broadcaster";
/** A transaction sent during the funding: what it does, its hash and its sender's nonce, from its signed bytes. */
export type FundingStep = { step: FundingStepName; txHash: Hex; nonce: number | null; from: Address | null };

/**
 * The funding of one open(), as instrumentContext enforces it. `ensure` relays the agent's authorization; it is called
 * right before the module's owner simulates `approve` of SpendGuard or `SpendGuard.fund` (the trigger). The guard is at
 * the Licensr key's actual broadcast (its signed bytes): the relay goes out only while `relaying` (fundingRelay's own
 * write), approve of SpendGuard and fund only once `relayed` holds this session's confirmed relay, fund only for
 * `account`, approve only for `value`. Outside a funding hook neither of them goes out at all.
 */
export type FundingHook = {
  ensure(account: Address | null): Promise<void>;
  account?: Address;
  value?: bigint;
  relaying?: boolean;
  relayed?: FundingResult | null;
  shouldSend?: () => boolean;
  /** The relay's hash and Licensr-key nonce, from its signed bytes, before they reach the node; awaited (a durable record may come first). */
  relaySent?(hash: Hex, nonce?: number): void | Promise<void>;
  steps?: FundingStep[];
};

/** The guard refused a broadcast of the Licensr key that is never part of a funding (another USDC call, another spender). */
export const OWNER_SEND_REFUSED = "owner_send_refused";

const OWNER_USDC_ABI = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [{ name: "spender", type: "address" }, { name: "value", type: "uint256" }],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [{ name: "to", type: "address" }, { name: "value", type: "uint256" }],
    outputs: [{ type: "bool" }],
  },
] as const;

export type OwnerCall =
  | { step: "relay" | "mint" | "configure" | "owner" | "usdc" }
  | { step: "approve"; spender: Address; value: bigint }
  | { step: "fund"; account: Address }
  | { step: "refund"; to: Address; value: bigint };

/** What a transaction of the Licensr key does, read from its signed bytes (to and calldata), not from what was simulated. */
export function ownerCall(ctx: Pick<SpendContext, "usdc" | "spendGuard" | "factory">, to: Address | null | undefined, data: Hex | undefined): OwnerCall {
  if (!to) return { step: "owner" };
  const input = data ?? "0x";
  const decode = (abi: readonly unknown[]) => {
    try {
      return decodeFunctionData({ abi: abi as never, data: input }) as { functionName: string; args?: readonly unknown[] };
    } catch {
      return null;
    }
  };
  if (isAddressEqual(to, ctx.usdc)) {
    const d = decode([...OWNER_USDC_ABI, ...EIP3009_ABI]);
    if (d?.functionName === "transferWithAuthorization") return { step: "relay" };
    if (d?.functionName === "approve") return { step: "approve", spender: getAddress(d.args![0] as Address), value: d.args![1] as bigint };
    if (d?.functionName === "transfer") return { step: "refund", to: getAddress(d.args![0] as Address), value: d.args![1] as bigint };
    return { step: "usdc" };
  }
  if (ctx.spendGuard && isAddressEqual(to, ctx.spendGuard)) {
    const d = decode(spendGuardAbi as readonly unknown[]);
    if (d?.functionName === "fund") return { step: "fund", account: getAddress(d.args![0] as Address) };
    if (d?.functionName === "configure") return { step: "configure" };
    return { step: "owner" };
  }
  if (ctx.factory && isAddressEqual(to, ctx.factory)) return { step: "mint" };
  return { step: "owner" };
}

/** True when `code` is the code of the error or of one of its causes (viem wraps what a transport throws). */
export function codeIn(e: unknown, code: string): boolean {
  for (let cur = e as { code?: unknown; cause?: unknown } | undefined, depth = 0; cur && depth < 8; cur = cur.cause as typeof cur, depth++) {
    if (cur.code === code) return true;
  }
  return false;
}

/**
 * The module's context with four instruments, all on its own clients: an explicit receipt timeout (the module calls
 * waitForTransactionReceipt without one), a watch on eth_sendRawTransaction, the module's only broadcast in submit,
 * a watch on the owner's simulations of the funding step (the relay's trigger), and a guard on every broadcast of the
 * Licensr key. During `during(hook, fn)` a broadcast checks hook.shouldSend first (false: nothing goes out), then records
 * the hash of the signed bytes in hook.sent and calls hook.onSent, then broadcasts. During `funding(hook, fn)` setup's
 * owner `approve` of SpendGuard and `fund` first await hook.ensure (the agent's money is relayed to Licensr there), and
 * the owner's broadcasts are recorded as steps. The guard on the Licensr key's signed transactions refuses, before they
 * reach the node: SpendGuard.fund and approve of SpendGuard without this session's confirmed relay, fund of another
 * Account, approve of another amount or spender, a relay outside fundingRelay's write and any other USDC call. So no
 * Account is funded from the Licensr key's own USDC even if the module stopped simulating first. Calls are serialized by
 * the caller, one hook at a time.
 */
export function instrumentContext(ctx: SpendContext, receiptTimeoutMs: number) {
  const client = ctx.publicClient;
  let hook: SendHook | null = null;
  let fundingHook: FundingHook | null = null;
  let refundHook: RefundHook | null = null;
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
    if (args.method === "eth_sendRawTransaction") {
      const raw = (args.params as Hex[] | undefined)?.[0];
      if (hook) {
        if (hook.shouldSend && !hook.shouldSend()) {
          hook.cancelled = true;
          throw new BackendError(SESSION_CLOSED);
        }
        if (raw) {
          hook.sent = keccak256(raw);
          const nonce = (() => {
            try {
              return parseTransaction(raw).nonce ?? null;
            } catch {
              return null;
            }
          })();
          hook.onSent?.(hook.sent, { nonce, from: ctx.broadcaster?.address ?? null });
        }
      } else if (fundingHook && raw) {
        const nonce = (() => {
          try {
            return parseTransaction(raw).nonce ?? null;
          } catch {
            return null;
          }
        })();
        fundingHook.steps?.push({ step: "broadcaster", txHash: keccak256(raw), nonce, from: ctx.broadcaster?.address ?? null });
      }
    }
    return client.request(args as never, options as never);
  }) as typeof client.request;

  const guardOwnerSend = async (raw: Hex) => {
    const tx = parseTransaction(raw);
    const hash = keccak256(raw);
    const call = ownerCall(ctx, tx.to, tx.data);
    const h = fundingHook;
    if (call.step === "relay") {
      if (!h?.relaying) throw new BackendError(FUNDING_REQUIRED, "transferWithAuthorization from the Licensr key outside a session's relay");
      if (h.shouldSend && !h.shouldSend()) throw new BackendError(SESSION_CLOSED);
      await h.relaySent?.(hash, tx.nonce);
    } else if (call.step === "approve") {
      if (!ctx.spendGuard || !isAddressEqual(call.spender, ctx.spendGuard)) throw new BackendError(OWNER_SEND_REFUSED, "the Licensr key approves only SpendGuard");
      if (!h?.relayed) throw new BackendError(FUNDING_REQUIRED, "approve of SpendGuard before the session's relayed funding is confirmed");
      if (h.value !== undefined && call.value !== h.value) throw new BackendError(OWNER_SEND_REFUSED, `approve of ${call.value} is not the relayed budget ${h.value}`);
    } else if (call.step === "fund") {
      if (!h?.relayed) throw new BackendError(FUNDING_REQUIRED, "SpendGuard.fund before the session's relayed funding is confirmed");
      if (h.account && !isAddressEqual(call.account, h.account)) throw new BackendError("funding_account_mismatch", `fund(${call.account}) is not this session's Account ${h.account}`);
    } else if (call.step === "refund") {
      // A USDC transfer from the Licensr key goes out only as the refund being paid: its recipient, its amount, once.
      const r = refundHook;
      if (!r || !isAddressEqual(call.to, r.to) || call.value !== r.value)
        throw new BackendError(OWNER_SEND_REFUSED, "a USDC transfer from the Licensr key goes out only as a session's refund, to its wallet and of its amount");
      if (r.sent) throw new BackendError(OWNER_SEND_REFUSED, `the refund ${r.sent} was already sent; it is never sent twice`);
      await r.onSent?.(hash, tx.nonce ?? null); // the durable record first: if it fails, nothing reaches the node
      r.sent = hash;
      r.sentNonce = tx.nonce ?? null;
      return;
    } else if (call.step === "usdc") {
      throw new BackendError(OWNER_SEND_REFUSED, "the Licensr key sends no USDC call but the relay, the approve of SpendGuard and a refund");
    }
    h?.steps?.push({ step: call.step, txHash: hash, nonce: tx.nonce ?? null, from: ctx.licensr });
  };
  const owner = ctx.owner;
  const guardedOwner: SpendContext["owner"] = owner && {
    ...owner,
    // The module's own account object, so the nonce manager stays shared with every write of the Licensr key (viem
    // resets it when a send throws, so a refused broadcast leaves no nonce gap). No retries here: a refusal is final,
    // and the inner client keeps its own transport's retries for the node.
    wallet: createWalletClient({
      account: owner.account as never,
      chain: ctx.chain as never,
      transport: custom(
        {
          async request(args: { method: string; params?: unknown }) {
            if (args.method === "eth_sendRawTransaction") {
              const raw = (args.params as Hex[] | undefined)?.[0];
              if (!raw) throw new BackendError(OWNER_SEND_REFUSED, "empty transaction");
              await guardOwnerSend(raw);
            }
            return owner.wallet.request(args as never);
          },
        },
        { retryCount: 0 },
      ),
    }) as unknown as NonNullable<SpendContext["owner"]>["wallet"],
  };
  return {
    ctx: {
      ...ctx,
      owner: guardedOwner,
      publicClient: { ...client, request, waitForTransactionReceipt: wait, simulateContract: simulate } as typeof client,
    } as SpendContext,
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
    /** While fn runs, the Licensr key may send exactly the transfer of h (to, value), once. */
    async refunding<T>(h: RefundHook, fn: () => Promise<T>): Promise<T> {
      refundHook = h;
      try {
        return await fn();
      } finally {
        refundHook = null;
      }
    },
  };
}

/** One refund as the guard lets it out: recipient and amount, then the hash and nonce of its signed bytes. */
export type RefundHook = { to: Address; value: bigint; sent: Hex | null; sentNonce: number | null; onSent?: (txHash: Hex, nonce: number | null) => void | Promise<void> };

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

/** EIP-3009 events: AuthorizationUsed on transferWithAuthorization and receiveWithAuthorization, AuthorizationCanceled on cancelAuthorization. */
const AUTHORIZATION_USED_EVENT = {
  type: "event",
  name: "AuthorizationUsed",
  inputs: [{ name: "authorizer", type: "address", indexed: true }, { name: "nonce", type: "bytes32", indexed: true }],
} as const;
const AUTHORIZATION_CANCELED_EVENT = { ...AUTHORIZATION_USED_EVENT, name: "AuthorizationCanceled" } as const;

/** The token's EIP-712 domain from name() and version(), checked against its DOMAIN_SEPARATOR (eip712Domain() reverts on USDC). */
export async function readFundingDomain(client: SpendContext["publicClient"], usdc: Address, chainId: number): Promise<FundingDomain> {
  const read = (functionName: "name" | "version" | "DOMAIN_SEPARATOR") => client.readContract({ address: usdc, abi: EIP3009_ABI, functionName });
  // The code only: a viem error carries the RPC URL (and a provider key in its path) in its message.
  const [name, version, separator] = (await Promise.all([read("name"), read("version"), read("DOMAIN_SEPARATOR")]).catch((e: unknown) => {
    throw new BackendError("funding_domain_unreadable", `USDC ${usdc}: name(), version() or DOMAIN_SEPARATOR() unreadable (${errorCode(e)})`);
  })) as [string, string, Hex];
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
    throw new BackendError("funding_domain_mismatch", `USDC ${usdc}: DOMAIN_SEPARATOR is not the domain of name(), version() and chain ${chainId}`);
  return domain;
}

/** Block range of one eth_getLogs request when the use of a funding nonce is looked up. */
export const AUTHORIZATION_LOG_CHUNK = 5_000n;

type ChainReader = SpendContext["publicClient"];

/**
 * How a used funding nonce was used, from the token's own events: AuthorizationUsed (a transfer by this authorization,
 * relayed by anyone) or AuthorizationCanceled (no money moved). FiatTokenV2_2 emits AuthorizationUsed and then, as the
 * very next log of the same call, the Transfer of that authorization; so the Transfer is the log right after the
 * AuthorizationUsed of this nonce (log index + 1, same transaction), never just any Transfer from the agent in the
 * receipt (a batch may carry several authorizations of one sender). Searched from `fromBlock` to `toBlock` (default: head).
 */
export async function findAuthorizationUse(
  client: Pick<ChainReader, "getBlockNumber" | "getLogs" | "getTransactionReceipt">,
  usdc: Address,
  agent: Address,
  nonce: Hex,
  fromBlock: bigint,
  toBlock?: bigint,
  /** The canonical hash of a block (a reconciliation's reader): the event's block must be it, else the read throws. */
  hashAt?: (n: bigint) => Promise<Hex>,
): Promise<AuthorizationUse> {
  const head = toBlock ?? (await client.getBlockNumber({ cacheTime: 0 }));
  for (let start = fromBlock < 0n ? 0n : fromBlock; start <= head; start += AUTHORIZATION_LOG_CHUNK) {
    const end = start + AUTHORIZATION_LOG_CHUNK - 1n < head ? start + AUTHORIZATION_LOG_CHUNK - 1n : head;
    const query = (event: typeof AUTHORIZATION_USED_EVENT | typeof AUTHORIZATION_CANCELED_EVENT) =>
      client.getLogs({ address: usdc, event, args: { authorizer: agent, nonce }, fromBlock: start, toBlock: end } as never) as Promise<
        { transactionHash: Hex; logIndex: number; blockNumber: bigint; blockHash: Hex }[]
      >;
    const [used, canceled] = await Promise.all([query(AUTHORIZATION_USED_EVENT), query(AUTHORIZATION_CANCELED_EVENT)]);
    const found = used[0] ?? canceled[0];
    if (found && hashAt && (await hashAt(found.blockNumber)).toLowerCase() !== found.blockHash.toLowerCase())
      throw new BackendError(BLOCK_REORGANIZED, `the event of ${found.transactionHash} is in block ${found.blockNumber} ${found.blockHash}, no longer the chain's block`);
    if (used[0]) {
      const receipt = (await client.getTransactionReceipt({ hash: used[0].transactionHash })) as TransactionReceipt;
      // The receipt by hash is read after the event: it must be the same block, or the chain changed in between.
      if (receipt.blockHash.toLowerCase() !== used[0].blockHash.toLowerCase())
        throw new BackendError(BLOCK_REORGANIZED, `the receipt of ${used[0].transactionHash} is in block ${receipt.blockHash}, its event in ${used[0].blockHash}`);
      return transferOfAuthorization(receipt, usdc, agent, nonce);
    }
    if (canceled[0]) return { kind: "canceled", txHash: canceled[0].transactionHash };
  }
  return { kind: "unknown" };
}

/** The Transfer made by the authorization (agent, nonce) in this receipt: the USDC log right after its AuthorizationUsed. */
export function transferOfAuthorization(receipt: Pick<TransactionReceipt, "logs" | "transactionHash">, usdc: Address, agent: Address, nonce: Hex): AuthorizationUse {
  const usedTopic = toEventSelector("AuthorizationUsed(address,bytes32)");
  const used = receipt.logs.find(
    (l) =>
      isAddressEqual(l.address, usdc) &&
      l.topics[0] === usedTopic &&
      l.topics[1] !== undefined &&
      isAddressEqual(getAddress(`0x${l.topics[1].slice(26)}`), agent) &&
      l.topics[2]?.toLowerCase() === nonce.toLowerCase(),
  );
  if (!used) return { kind: "transfer", txHash: receipt.transactionHash, from: null, to: null, value: null };
  const next = receipt.logs.find((l) => l.logIndex === used.logIndex + 1 && isAddressEqual(l.address, usdc));
  const t = next ? parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: [next] as never })[0] : undefined;
  if (!t) return { kind: "transfer", txHash: receipt.transactionHash, from: null, to: null, value: null };
  return { kind: "transfer", txHash: receipt.transactionHash, from: getAddress(t.args.from), to: getAddress(t.args.to), value: String(t.args.value) };
}

/** The relay's exact receipt is not there and the sender's confirmed nonce has passed it: another transaction took its nonce. */
export const RELAY_REPLACED = "replaced";

/**
 * The receipt of exactly this transaction: a replacement by the sender's nonce (another transaction of the same key,
 * even one that moves the same amount) never counts, as in the module's waitForExactReceipt; viem's replacement
 * detection is off, so the wait ends only on this hash. A receipt read after the wait gave up counts only with the same
 * confirmations. Otherwise the result is unknown: RELAY_REPLACED when `sender`'s mined nonce has passed the
 * transaction's (it can never be mined), else the timeout or the error code.
 */
export async function exactReceipt(
  waiter: Pick<ChainReader, "waitForTransactionReceipt">,
  reader: Pick<ChainReader, "getTransactionReceipt" | "getBlockNumber" | "getTransactionCount" | "getTransaction" | "getBlock">,
  hash: Hex,
  confirmations: number,
  sender?: { address: Address; nonce: number | null; fromBlock?: bigint | null },
): Promise<{ receipt: TransactionReceipt } | { unknown: string }> {
  try {
    const r = (await waiter.waitForTransactionReceipt({ hash, confirmations, checkReplacement: false })) as unknown as TransactionReceipt;
    if (r.transactionHash.toLowerCase() !== hash.toLowerCase()) return { unknown: RELAY_REPLACED };
    return { receipt: r };
  } catch (e) {
    const waited = receiptTimedOut(e) ? RECEIPT_TIMEOUT : `relay_error: ${errorCode(e)}`;
    const final = await finalAt(reader, hash, sender?.nonce ?? null, sender?.address ?? null, confirmations, sender?.fromBlock ?? null);
    if (final.status === "success" || final.status === "reverted") return { receipt: final.receipt! };
    if (final.status === "dropped") return { unknown: RELAY_REPLACED };
    return { unknown: final.unread ? `${waited}; ${final.unread}` : waited };
  }
}

/**
 * A transaction's state at the block `confirmations` deep (txStateAt), that block's hash read again last: a final
 * status (success, reverted, dropped) only when it still stands; a changed block turns it into unreadable.
 */
export async function finalAt(
  reader: Pick<ChainReader, "getTransactionReceipt" | "getBlockNumber" | "getTransactionCount" | "getTransaction" | "getBlock">,
  hash: Hex,
  nonce: number | null,
  sender: Address | null,
  confirmations: number,
  fromBlock: bigint | null,
): Promise<{ status: TxStatus; receipt: TransactionReceipt | null; unread?: string }> {
  let at: ConfirmedBlock;
  try {
    at = await confirmedBlock(reader, confirmations);
  } catch (e) {
    return { status: "unreadable", receipt: null, unread: `confirmed block: ${errorCode(e)}` };
  }
  const st = await txStateAt(reader, hash, nonce, sender, at, blockHashes(reader, at), fromBlock);
  const changed = await blockChanged(reader, at);
  return changed ? { status: "unreadable", receipt: null, unread: changed } : st;
}

/** The agent's Transfer to Licensr of exactly the value, in this receipt. */
const movedIn = (receipt: TransactionReceipt, usdc: Address, a: SignedFunding["authorization"]) =>
  receipt.status === "success" &&
  parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).some(
    (l) => isAddressEqual(l.address, usdc) && isAddressEqual(l.args.from, a.from) && isAddressEqual(l.args.to, a.to) && l.args.value === a.value,
  );

/** The relay of one open(): the funding hook plus what it sent and learned. */
export type RelayHook = FundingHook & {
  steps: FundingStep[];
  relayed: FundingResult | null;
  /** The funding step began reading the chain for this authorization: from then on a failure gets a reconciliation. */
  started: boolean;
  /** Hash of the relay's signed bytes, set before they reached the node: from then on its result can only be looked up. */
  sent: Hex | null;
  /** The relay's nonce of the Licensr key (from the same bytes): once the key's mined nonce passes it, it can never be mined. */
  sentNonce: number | null;
  /** How the nonce had been used when the relay found it used. */
  use: AuthorizationUse | null;
};

/**
 * Relays the agent's funding authorization from the Licensr key, at most once per open(): `ensure` runs right before
 * the owner's approve or fund. Reads first (fund target, nonce state, balance), simulates, then writes through the
 * guarded owner wallet: the hash of the signed bytes is reported (onFundingSent, awaited) before they reach the node, so
 * a lost answer still leaves the hash to look up. Then the exact receipt (no replacement) must carry the Transfer
 * agent -> Licensr of exactly the value. Throws (and nothing more is funded) on any failure: SESSION_CLOSED when the
 * session closed before the broadcast, AuthorizationUsedError with how the nonce was used, FUNDING_UNCONFIRMED when the
 * relay went out (or may have) and its exact receipt is not there, FUNDING_RELAY_FAILED when it did not move the budget.
 */
export function fundingRelay(
  ctx: SpendContext,
  raw: ChainReader,
  p: OpenParams,
  account: Address,
  opts?: OpenOptions,
  fromBlock: () => Promise<bigint> = async () => 0n,
): RelayHook {
  const a = p.funding.authorization;
  const hook: RelayHook = {
    account,
    value: a.value,
    relaying: false,
    relayed: null,
    shouldSend: opts?.shouldSend,
    steps: [],
    started: false,
    sent: null,
    sentNonce: null,
    use: null,
    async relaySent(hash, nonce) {
      hook.sent = hash;
      hook.sentNonce = nonce ?? null;
      await opts?.onFundingSent?.(hash);
    },
    async ensure(target) {
      if (target && !isAddressEqual(target, account)) throw new BackendError("funding_account_mismatch", `fund(${target}) is not this session's Account ${account}`);
      if (hook.relayed) return;
      if (hook.sent) throw new BackendError(FUNDING_UNCONFIRMED, `transferWithAuthorization ${hook.sent} has no confirmed result; it is never sent twice`);
      if (!isAddressEqual(a.to, ctx.licensr)) throw new BackendError("wrong_recipient", "the funding authorization does not pay the Licensr key");
      const owner = ctx.owner;
      if (!owner) throw new BackendError("live_config", "the funding relay needs the Licensr key");
      hook.started = true;
      const usedBy = async () => {
        hook.use = await findAuthorizationUse(raw, ctx.usdc, a.from, a.nonce, await fromBlock()).catch((): AuthorizationUse => ({ kind: "unknown" }));
        return new AuthorizationUsedError(hook.use);
      };
      const [used, balance] = await Promise.all([
        raw.readContract({ address: ctx.usdc, abi: EIP3009_ABI, functionName: "authorizationState", args: [a.from, a.nonce] }) as Promise<boolean>,
        raw.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: "balanceOf", args: [a.from] }),
      ]);
      if (used) throw await usedBy();
      if (balance < a.value) throw new BackendError(INSUFFICIENT_BALANCE);
      const sig = parseSignature(p.funding.signature);
      const v = Number(sig.v ?? 27n + BigInt(sig.yParity));
      const args = [a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, v, sig.r, sig.s] as const;
      const call = { address: ctx.usdc, abi: EIP3009_ABI, functionName: "transferWithAuthorization", args, account: owner.account } as const;
      // A revert here costs nothing. Someone may have executed this authorization since the read above (anyone holding
      // the signature can): then the refusal says how the nonce was used, and the reconciliation reads where the money is.
      await raw.simulateContract(call as never).catch(async (e: unknown) => {
        const nowUsed = await (raw.readContract({ address: ctx.usdc, abi: EIP3009_ABI, functionName: "authorizationState", args: [a.from, a.nonce] }) as Promise<boolean>).catch(() => false);
        throw nowUsed ? await usedBy() : e;
      });
      // The session may have closed while setup ran (the /done ceiling): then the agent's money does not move. Checked
      // here and again by the guard at the broadcast itself, after nonce, fees and signing.
      if (opts?.shouldSend && !opts.shouldSend()) throw new BackendError(SESSION_CLOSED);
      hook.relaying = true;
      let returned: Hex | null = null;
      try {
        returned = (await owner.wallet.writeContract({ ...call, chain: ctx.chain } as never)) as Hex;
      } catch (e) {
        if (!hook.sent) throw codeIn(e, SESSION_CLOSED) ? new BackendError(SESSION_CLOSED) : e; // nothing reached the node
        // The signed bytes went to the node and the answer was lost: the hash is known, the result is looked up below.
      } finally {
        hook.relaying = false;
      }
      if (!hook.sent && returned) await hook.relaySent!(returned); // an unguarded owner wallet (tests): the returned hash
      const hash = hook.sent!;
      const got = await exactReceipt(ctx.publicClient, raw, hash, ctx.confirmations, { address: owner.account.address, nonce: hook.sentNonce, fromBlock: p.fundingFromBlock ?? null });
      if ("unknown" in got) {
        opts?.onFunding?.({ outcome: "unknown", txHash: hash, reason: got.unknown });
        throw new BackendError(FUNDING_UNCONFIRMED, `transferWithAuthorization ${hash} has no exact receipt (${got.unknown})`);
      }
      if (!movedIn(got.receipt, ctx.usdc, a)) {
        opts?.onFunding?.({ outcome: "failed", txHash: hash, reason: got.receipt.status !== "success" ? "reverted" : "no_transfer" });
        throw new BackendError(FUNDING_RELAY_FAILED, `transferWithAuthorization ${hash} did not move the budget`);
      }
      hook.relayed = { outcome: "completed", txHash: hash, relayedNow: true, from: a.from, to: a.to, value: String(a.value) };
      opts?.onFunding?.(hook.relayed);
    },
  };
  return hook;
}

/** True when an error (or one of its causes) is the viem error of this name: the same class may come from another viem copy. */
function errorNamed(e: unknown, name: string): boolean {
  for (let cur = e as { name?: unknown; cause?: unknown } | undefined, depth = 0; cur && depth < 8; cur = cur.cause as typeof cur, depth++) {
    if (cur.name === name) return true;
  }
  return false;
}

/**
 * Where the agent's budget is after an open() past the funding step, read back from the chain at one block B (the
 * head when the reconciliation starts): SpendGuard.funded(account), the Account's balance, the nonce's state and every
 * call read at B; receipts count only when mined at or before B (one mined later was pending at B); the sender's
 * nonce is read at B. A failed read is recorded in `unread` and never taken as false or not found: the location is
 * then unknown. A relay, approve or fund sent without a final outcome makes it in_flight. Manual return (location
 * licensr) only on confirmed facts: the agent's transfer to the Licensr key (by the relay's exact receipt, or by the
 * transaction that used the nonce, its own Transfer matched on from, to and value), funded false, and every approve and
 * fund sent mined or dropped (fund never succeeded).
 */
/** A block changed under a read (a reorganization): what was read from it is not concluded on. */
export const BLOCK_REORGANIZED = "block_reorganized";

/** The block a final conclusion stands on: `confirmations` deep (the head counts as one), with its hash. */
export type ConfirmedBlock = { number: bigint; hash: Hex; confirmations: number };

export async function confirmedBlock(raw: Pick<ChainReader, "getBlockNumber" | "getBlock">, confirmations: number): Promise<ConfirmedBlock> {
  const depth = Math.max(1, Math.floor(confirmations) || 1);
  const head = await raw.getBlockNumber({ cacheTime: 0 });
  const number = head >= BigInt(depth - 1) ? head - BigInt(depth - 1) : 0n;
  const block = await raw.getBlock({ blockNumber: number });
  if (!block.hash) throw new BackendError(BLOCK_REORGANIZED, `block ${number} has no hash`);
  return { number, hash: block.hash, confirmations: depth };
}

/** Canonical block hashes by number, each read once: a receipt or an event counts only in the chain's own block. */
export function blockHashes(raw: Pick<ChainReader, "getBlock">, at: ConfirmedBlock): (n: bigint) => Promise<Hex> {
  const known = new Map<bigint, Promise<Hex>>([[at.number, Promise.resolve(at.hash)]]);
  return (n) => {
    let h = known.get(n);
    if (!h) {
      h = raw.getBlock({ blockNumber: n }).then((b) => {
        if (!b.hash) throw new BackendError(BLOCK_REORGANIZED, `block ${n} has no hash`);
        return b.hash;
      });
      known.set(n, h);
    }
    return h;
  };
}

/** Null when block `at` still has its hash (read last, after every other fact), else what changed. */
export async function blockChanged(raw: Pick<ChainReader, "getBlock">, at: ConfirmedBlock): Promise<string | null> {
  try {
    const now = await raw.getBlock({ blockNumber: at.number });
    return now.hash?.toLowerCase() === at.hash.toLowerCase() ? null : `block ${at.number} is now ${now.hash}, not ${at.hash} (a reorganization)`;
  } catch (e) {
    return `block ${at.number} hash: ${errorCode(e)}`;
  }
}

/**
 * The transaction that used `sender`'s nonce by the confirmed block `at`: null while the nonce is still free there;
 * "before" when it was used at or before `fromBlock` (read before the transaction in question existed, so not it);
 * else the hash of the transaction with that sender and nonce, read in the block where the sender's count passed the
 * nonce (found by bisection between `fromBlock` and `at`, the block checked against the chain's hash). A failed read
 * throws: a nonce is never taken as free or used on a read that did not answer.
 */
export async function nonceUser(
  raw: Pick<ChainReader, "getTransactionCount" | "getBlock">,
  sender: Address,
  nonce: number,
  fromBlock: bigint | null,
  at: ConfirmedBlock,
  hashAt: (n: bigint) => Promise<Hex>,
): Promise<null | "before" | Hex> {
  const count = (n: bigint) => raw.getTransactionCount({ address: sender, blockNumber: n });
  if ((await count(at.number)) <= nonce) return null;
  let low = -1n; // the sender's count at `low` is at most the nonce (-1: before genesis)
  if (fromBlock !== null && fromBlock < at.number) {
    if ((await count(fromBlock)) > nonce) return "before";
    low = fromBlock;
  }
  let high = at.number; // the count at `high` passed the nonce
  while (high - low > 1n) {
    const mid = (low + high) / 2n;
    if ((await count(mid)) > nonce) high = mid;
    else low = mid;
  }
  const block = await raw.getBlock({ blockNumber: high, includeTransactions: true });
  if (!block.hash || block.hash.toLowerCase() !== (await hashAt(high)).toLowerCase())
    throw new BackendError(BLOCK_REORGANIZED, `block ${high} changed while the user of nonce ${nonce} of ${sender} was read`);
  const tx = (block.transactions as { hash: Hex; from: Address; nonce: number }[]).find((t) => typeof t === "object" && isAddressEqual(t.from, sender) && Number(t.nonce) === nonce);
  if (!tx) throw new BackendError("nonce_user_unread", `block ${high} passes nonce ${nonce} of ${sender} but holds no such transaction`);
  return tx.hash;
}

/**
 * The state of one transaction as of block B (see TxStatus): its receipt counts only when mined at or before B; unknown
 * to the node, it is dropped once its sender's nonce at B passed it, else not_found. A failed read is `unread` (what
 * failed and its error code) with status unreadable, never not found.
 */
export async function txStateAt(
  raw: Pick<ChainReader, "getTransactionReceipt" | "getTransaction" | "getTransactionCount" | "getBlock">,
  hash: Hex,
  nonce: number | null,
  sender: Address | null,
  at: ConfirmedBlock,
  /** Canonical block hashes (blockHashes): a receipt counts only in the chain's own block, else it is unreadable. */
  hashAt: (n: bigint) => Promise<Hex>,
  /** A block read before the transaction was sent (nonceUser), or null. */
  fromBlock: bigint | null,
): Promise<{ status: TxStatus; receipt: TransactionReceipt | null; unread?: string }> {
  const block = at.number;
  let receipt: TransactionReceipt | null = null;
  try {
    receipt = (await raw.getTransactionReceipt({ hash })) as TransactionReceipt;
  } catch (e) {
    if (!errorNamed(e, "TransactionReceiptNotFoundError")) return { status: "unreadable", receipt: null, unread: `receipt ${hash}: ${errorCode(e)}` };
  }
  if (receipt && receipt.blockNumber <= block) {
    let canonical: Hex;
    try {
      canonical = await hashAt(receipt.blockNumber);
    } catch (e) {
      return { status: "unreadable", receipt: null, unread: `block ${receipt.blockNumber} of ${hash}: ${errorCode(e)}` };
    }
    if (canonical.toLowerCase() !== receipt.blockHash.toLowerCase())
      return { status: "unreadable", receipt: null, unread: `receipt ${hash}: block ${receipt.blockNumber} is ${canonical}, the receipt says ${receipt.blockHash} (${BLOCK_REORGANIZED})` };
  }
  if (receipt && receipt.blockNumber <= block) return { status: receipt.status === "success" ? "success" : "reverted", receipt };
  if (receipt) return { status: "pending", receipt: null }; // mined after B: at B it was not
  try {
    await raw.getTransaction({ hash });
    return { status: "pending", receipt: null };
  } catch (e) {
    if (!errorNamed(e, "TransactionNotFoundError")) return { status: "unreadable", receipt: null, unread: `transaction ${hash}: ${errorCode(e)}` };
  }
  if (nonce === null || !sender) return { status: "not_found", receipt: null };
  // Unknown to the node: dropped only when another transaction of the sender holds its nonce at B (read in its block);
  // a nonce still free is not_found; this very transaction at its nonce without a receipt is a read that disagrees.
  let user: null | "before" | Hex;
  try {
    user = await nonceUser(raw, sender, nonce, fromBlock, at, hashAt);
  } catch (e) {
    return { status: "unreadable", receipt: null, unread: `nonce ${nonce} of ${sender}: ${errorCode(e)}` };
  }
  if (user === null) return { status: "not_found", receipt: null };
  if (user !== "before" && user.toLowerCase() === hash.toLowerCase())
    return { status: "unreadable", receipt: null, unread: `transaction ${hash}: mined at nonce ${nonce}, its receipt not found` };
  return { status: "dropped", receipt: null };
}

export async function reconcileFunding(
  ctx: Pick<SpendContext, "usdc" | "spendGuard" | "licensr"> & { confirmations?: number },
  raw: Pick<ChainReader, "getTransactionReceipt" | "getTransaction" | "getTransactionCount" | "readContract" | "getBlockNumber" | "getBlock" | "getLogs">,
  p: ReconcileParams,
  account: Address,
  relay: Pick<RelayHook, "sent" | "sentNonce" | "steps">,
  error: unknown,
  fromBlock?: bigint,
  /** The block to read at (a refund reads its other facts there too, and checks its hash itself); default: confirmedBlock now. */
  atBlock?: ConfirmedBlock,
): Promise<FundingReconciliation> {
  const a = p.funding.authorization;
  const unread: string[] = [];
  const failed = (what: string) => (e: unknown) => {
    unread.push(`${what}: ${errorCode(e)}`);
    return null;
  };
  const base = {
    applicationIdHash: keccak256(toHex(p.applicationId)),
    account,
    agent: p.agent,
    licensr: ctx.licensr,
    value: String(a.value),
    setupError: error ? errorCode(error) : null,
  };
  const confirmations = atBlock?.confirmations ?? Math.max(1, Math.floor(ctx.confirmations ?? 1) || 1);
  const at0 = atBlock ?? (await confirmedBlock(raw, confirmations).catch(failed("confirmed block")));
  const block = at0 ? at0.number : null;
  if (!at0 || block === null) {
    return {
      ...base, block: null, blockHash: null, confirmations, relay: relay.sent ? { txHash: relay.sent, nonce: relay.sentNonce, status: "unreadable", moved: null } : null, authorization: null,
      funded: null, accountBalance: null, location: "unknown", manualReturn: false, basis: "the chain head is unreadable: nothing was read",
      unread, steps: relay.steps.map((x) => ({ step: x.step, txHash: x.txHash, nonce: x.nonce, from: x.from, status: "unreadable" as const })),
    };
  }
  const at = { blockNumber: block };
  const hashAt = blockHashes(raw, at0);
  const stateOf = async (hash: Hex, nonce: number | null, sender: Address | null) => {
    const r = await txStateAt(raw, hash, nonce, sender, at0, hashAt, p.fundingFromBlock ?? null);
    if (r.unread) unread.push(r.unread);
    return r;
  };
  const relayState = relay.sent ? await stateOf(relay.sent, relay.sentNonce, ctx.licensr) : null;
  const [funded, balance, used, steps] = await Promise.all([
    (raw.readContract({ address: ctx.spendGuard, abi: spendGuardAbi as never, functionName: "funded", args: [account], ...at }) as Promise<boolean>).catch(failed("SpendGuard.funded")),
    raw.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: "balanceOf", args: [account], ...at }).catch(failed("Account balance")),
    (raw.readContract({ address: ctx.usdc, abi: EIP3009_ABI, functionName: "authorizationState", args: [a.from, a.nonce], ...at }) as Promise<boolean>).catch(failed("authorizationState")),
    Promise.all(relay.steps.map(async (x) => ({ step: x.step, txHash: x.txHash, nonce: x.nonce, from: x.from, status: (await stateOf(x.txHash, x.nonce, x.from)).status }))),
  ]);
  const moved = relayState?.receipt ? movedIn(relayState.receipt, ctx.usdc, a) : null;
  let authorization: FundingReconciliation["authorization"] = null;
  if (moved !== true) {
    if (used === null) authorization = { kind: "unreadable" };
    else if (!used) authorization = { kind: "unused" };
    else {
      const start = fromBlock ?? (block > 2_000n ? block - 2_000n : 0n);
      authorization = await findAuthorizationUse(raw, ctx.usdc, a.from, a.nonce, start, block, hashAt).catch((e: unknown): AuthorizationUse => {
        failed("authorization logs")(e);
        return { kind: "unknown" };
      });
    }
  }
  const use = authorization as { kind: string; txHash?: Hex | null; from?: Address | null; to?: Address | null; value?: string | null } | null;
  const transferMatches =
    use?.kind === "transfer" && !!use.from && !!use.to && isAddressEqual(use.from, a.from) && isAddressEqual(use.to, ctx.licensr) && use.value === String(a.value);
  const atLicensr = moved === true || transferMatches;
  const funds = steps.filter((x) => x.step === "fund");
  // approve and fund sent by this open(): until each has a final outcome (mined, or dropped: another transaction of
  // the Licensr key holds its nonce) the budget may still move, so nothing goes back to the agent.
  const ownerSteps = steps.filter((x) => x.step === "fund" || x.step === "approve");
  const relayDesc = relay.sent ? `relay ${relay.sent} ${relayState!.status}` : "no relay sent";
  const decide = (): Pick<FundingReconciliation, "location" | "basis"> => {
    if (funded === null) return { location: "unknown", basis: "SpendGuard.funded is unreadable" };
    if (funded) return { location: "account", basis: `SpendGuard.funded is true at block ${block}` };
    if (atLicensr) {
      const by = moved === true ? `the relay's exact receipt (${relay.sent})` : `transaction ${use!.txHash} (its Transfer ${a.from} -> ${ctx.licensr} of ${a.value})`;
      const unreadable = ownerSteps.filter((x) => x.status === "unreadable");
      if (unreadable.length) return { location: "unknown", basis: `the transfer to the Licensr key is confirmed by ${by}, but the state of ${unreadable.map((x) => `${x.step} ${x.txHash}`).join(", ")} is unreadable` };
      const open = ownerSteps.filter((x) => x.status === "pending" || x.status === "not_found");
      if (open.length)
        return {
          location: "in_flight",
          basis: `the transfer to the Licensr key is confirmed by ${by}; ${open.map((x) => `${x.step} ${x.txHash} ${x.status}`).join(", ")} has no final outcome yet (the Licensr key's nonce at block ${block} has not passed it), so the budget may still reach the Account`,
        };
      if (funds.some((x) => x.status === "success")) return { location: "unknown", basis: "a fund transaction succeeded while SpendGuard.funded reads false" };
      const fundState = funds.length ? `fund ${funds.map((x) => `${x.txHash} ${x.status}`).join(", ")}` : "fund was never sent";
      return { location: "licensr", basis: `the transfer to the Licensr key is confirmed by ${by}; SpendGuard.funded is false at block ${block} and ${fundState}` };
    }
    if (relayState?.status === "unreadable") return { location: "unknown", basis: `${relayDesc}: its state is unreadable` };
    if (!authorization || authorization.kind === "unreadable") return { location: "unknown", basis: "authorizationState is unreadable" };
    if (authorization.kind === "unknown" || authorization.kind === "transfer")
      return { location: "unknown", basis: authorization.kind === "transfer" ? `the nonce was used by ${use!.txHash}, whose own Transfer is not the agent's budget to the Licensr key` : "the nonce is used and its use was not found" };
    if (relayState && (relayState.status === "pending" || relayState.status === "not_found"))
      return { location: "in_flight", basis: `${relayDesc}: it may still be mined and move the budget to the Licensr key` };
    return {
      location: "agent",
      basis: authorization.kind === "canceled" ? `the authorization was cancelled (${authorization.txHash}); ${relayDesc}` : `the authorization is unused at block ${block}; ${relayDesc}`,
    };
  };
  const decided = decide();
  // Every fact stands on block B: read its hash again last; another hash (a reorganization) concludes nothing. A refund
  // passes its block and checks it itself, after its own reads too.
  if (!atBlock) {
    const changed = await blockChanged(raw, at0);
    if (changed) unread.push(changed);
  }
  // A conclusion rests only on what was read: any read that failed (a step's state, a nonce, the Account's balance)
  // leaves the location unknown, whatever the other reads say.
  const { location, basis } =
    unread.length && decided.location !== "unknown" ? { location: "unknown" as const, basis: `${decided.basis}; but ${unread.join(", ")}: unread, so nothing is concluded` } : decided;
  return {
    ...base,
    block: String(block),
    blockHash: at0.hash,
    confirmations,
    relay: relay.sent && relayState ? { txHash: relay.sent, nonce: relay.sentNonce, status: relayState.status, moved } : null,
    authorization,
    funded,
    accountBalance: balance === null ? null : String(balance),
    location,
    manualReturn: location === "licensr",
    basis,
    unread,
    steps,
  };
}

/**
 * A session's refund by chain, every fact read at one block B: each payment the session sent without a final result
 * (pending or not found while its sender's nonce has not passed it: a refusal), then SpendGuard.funded and the
 * Account's USDC balance. Funded: the refund is that balance (direct transfers to the Account included). Not funded
 * after a failed setup: the funding reconciliation at B; the whole budget only when it finds it on the Licensr key for
 * good (location licensr). A failed read refuses, never stands for zero or not found.
 */
export async function refundQuoteOnChain(
  ctx: Pick<SpendContext, "usdc" | "spendGuard" | "licensr"> & { confirmations?: number },
  raw: Pick<ChainReader, "getTransactionReceipt" | "getTransaction" | "getTransactionCount" | "readContract" | "getBlockNumber" | "getBlock" | "getLogs">,
  input: RefundInput,
): Promise<RefundQuote> {
  let at0: ConfirmedBlock;
  try {
    at0 = await confirmedBlock(raw, ctx.confirmations ?? 1);
  } catch (e) {
    return { ok: false, block: null, refusal: "unread", basis: `the confirmed block is unreadable (${errorCode(e)})` };
  }
  const block = at0.number;
  const B = String(block);
  const hashAt = blockHashes(raw, at0);
  const quote = async (): Promise<RefundQuote> => {
    for (const t of input.payments) {
      // Every payment the session sent, finished or not, must be final in block B (mined in it or below, or replaced
      // there): one mined above B, or still open, would leave B's balance with money it already spent.
      const st = await txStateAt(raw, t.txHash, t.nonce, t.from, at0, hashAt, input.params.fundingFromBlock ?? null);
      if (st.unread) return { ok: false, block: B, refusal: "unread", basis: `payment ${st.unread}` };
      if (st.status === "pending" || st.status === "not_found")
        return { ok: false, block: B, refusal: "payment_in_flight", basis: `payment ${t.txHash} is ${st.status} at block ${block} (${at0.confirmations} confirmations): it may still move the Account's balance` };
    }
    const at = { blockNumber: block };
    const settled = <T>(job: Promise<T>) => job.then((v) => ({ v }), (e: unknown) => ({ e }));
    const [funded, balance] = await Promise.all([
      settled(raw.readContract({ address: ctx.spendGuard, abi: spendGuardAbi as never, functionName: "funded", args: [input.account], ...at }) as Promise<boolean>),
      settled(raw.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: "balanceOf", args: [input.account], ...at })),
    ]);
    if ("e" in funded) return { ok: false, block: B, refusal: "unread", basis: `SpendGuard.funded: ${errorCode(funded.e)}` };
    if (funded.v) {
      if ("e" in balance) return { ok: false, block: B, refusal: "unread", basis: `Account balance: ${errorCode(balance.e)}` };
      return { ok: true, block: B, amount: balance.v, source: "account_balance", basis: `SpendGuard.funded is true and the Account ${input.account} holds ${balance.v} at block ${block} (${at0.confirmations} confirmations)` };
    }
    if (input.setup === "funded") return { ok: false, block: B, refusal: "not_settled", basis: `the setup finished but SpendGuard.funded reads false at block ${block}` };
    if (!input.relay) return { ok: false, block: B, refusal: "not_settled", basis: "the funding relay went out and the session recorded no reconciliation of it" };
    const rec = await reconcileFunding(ctx, raw, input.params, input.account, input.relay, null, input.params.fundingFromBlock, at0);
    if (rec.location === "licensr" && rec.manualReturn)
      return { ok: true, block: B, amount: input.params.funding.authorization.value, source: "licensr_budget", basis: rec.basis };
    if (rec.location === "in_flight") return { ok: false, block: B, refusal: "funding_in_flight", basis: rec.basis };
    if (rec.location === "agent") return { ok: false, block: B, refusal: "nothing_to_refund", basis: rec.basis };
    return { ok: false, block: B, refusal: rec.unread.length ? "unread" : "not_settled", basis: rec.basis };
  };
  const q = await quote();
  // Every fact stands on block B: its hash read again last; another hash (a reorganization) pays nothing now.
  const changed = await blockChanged(raw, at0);
  if (changed) return { ok: false, block: B, refusal: "not_settled", basis: `${q.basis}; but ${changed}: nothing is concluded` };
  return q;
}

/** The refund's transfer in its exact receipt: Licensr -> `to` of exactly `amount`. */
const refundMoved = (receipt: TransactionReceipt, usdc: Address, from: Address, to: Address, amount: bigint) =>
  receipt.status === "success" &&
  parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs }).some(
    (l) => isAddressEqual(l.address, usdc) && isAddressEqual(l.args.from, from) && isAddressEqual(l.args.to, to) && l.args.value === amount,
  );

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
  /** Fork: test USDC for the Licensr key before it pays a refund. */
  beforeRefund?: (amount: bigint) => Promise<void>;
  refundCap?: bigint | null;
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
  // Where a search for a nonce's use starts when the session gives no block of its own (it holds its first read).
  const fromBlockOr = async (given?: bigint) => {
    if (given !== undefined) return given;
    const head = await raw.getBlockNumber({ cacheTime: 0 });
    return head > 2_000n ? head - 2_000n : 0n;
  };
  // Refunds sent (completed, or unknown and held): the ceiling counts every one that may have paid (refundCeiling).
  const ceiling = refundCeiling(o.refundCap ?? null);
  const b: SpendBackend = {
    kind: o.kind,
    refundCap: o.refundCap ?? null,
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
      // One block for all three reads: the balance and the nonce's state as of the block whose time is returned.
      const block = await raw.getBlock();
      const at = { blockNumber: block.number! };
      const [balance, used] = await Promise.all([
        raw.readContract({ address: ctx.usdc, abi: erc20Abi, functionName: "balanceOf", args: [agent], ...at }),
        raw.readContract({ address: ctx.usdc, abi: EIP3009_ABI, functionName: "authorizationState", args: [agent, nonce], ...at }) as Promise<boolean>,
      ]);
      return { balance, used, chainTime: block.timestamp, block: block.number! };
    },
    async authorizationUse(agent, nonce, fromBlock) {
      return findAuthorizationUse(raw, ctx.usdc, agent, nonce, await fromBlockOr(fromBlock));
    },
    ...(o.faucet ? { faucet: o.faucet } : {}),
    async open(p, opts) {
      // Setup mints the Account and funds it with exactly the budget through the Licensr key. The agent's
      // authorization is checked before anything is sent, and relayed right before approve + fund (fundingRelay):
      // the Licensr key's own USDC never funds an Account, it pays gas only.
      const expected = accountAddressFor(ctx, p.applicationId);
      // Once the relay went out, a failure anywhere later (approve, fund, the history read, the protocol version) or a
      // session that closed meanwhile gets a reconciliation: where the agent's money is, by the chain, with every step.
      // So does a nonce found used before our own relay (another sender executed the agent's authorization while this
      // open() waited in the queue): nothing of ours went out, the record reads by the nonce where the budget went.
      const held: { relay: RelayHook | null } = { relay: null };
      const settle = async (error: unknown) => {
        const relay = held.relay?.sent || held.relay?.started ? held.relay : error instanceof AuthorizationUsedError ? { sent: null, sentNonce: null, steps: [] } : null;
        if (relay) opts?.onFundingSettled?.(await reconcileFunding(ctx, raw, p, expected, relay, error, p.fundingFromBlock));
      };
      let s: Awaited<ReturnType<typeof setup>> & { funding: FundingResult };
      let protocolVersion: string;
      try {
        s = await serial(async () => {
          if (opts?.shouldSend && !opts.shouldSend()) throw new BackendError(SESSION_CLOSED);
          await o.beforeSend?.();
          await assertFunding(b, p);
          const relay = fundingRelay(ctx, raw, p, expected, opts, () => fromBlockOr(p.fundingFromBlock));
          held.relay = relay;
          const r = await instrumented.funding(relay, () =>
            setup(ctx, {
              applicationId: p.applicationId,
              agentAddress: p.agent,
              payees: p.payees,
              perPaymentLimit: p.perPaymentLimit,
              budget: p.budget,
            }),
          );
          // Funded before this call (no approve or fund now): not by this session's authorization, so not served.
          if (!relay.relayed) throw new BackendError("funding_not_relayed", `Account ${r.accountAddress} was funded without this session's authorization`);
          return { ...r, funding: relay.relayed };
        });
        let version = versions.get(s.accountAddress);
        if (!version) versions.set(s.accountAddress, (version = resolveProtocolVersion(ctx.publicClient as never, s.accountAddress)));
        protocolVersion = await version;
      } catch (e) {
        await settle(e).catch(() => undefined); // the setup's own error is what open() reports
        throw e;
      }
      // Finished after the session closed (its journal is frozen): the record still says where the money went.
      if (opts?.shouldSend && !opts.shouldSend()) await settle(null).catch(() => undefined);
      const account = s.accountAddress;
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
    refundQuote: (input) => refundQuoteOnChain(ctx, raw, input),
    refund(to, amount, opts) {
      // In the process-wide queue: the Licensr key's writes (setups, refunds) never interleave.
      return serial(async (): Promise<RefundOutcome> => {
        if (amount <= 0n) throw new BackendError("refund_amount_invalid", "a refund moves a positive amount");
        const owner = ctx.owner;
        if (!owner) throw new BackendError("live_config", "the refund needs the Licensr key");
        // Held against the ceiling (and written, with a ceiling) before anything is sent; freed only on proof that nothing moved.
        const key = opts?.key ?? `refund-${randomUUID()}`;
        ceiling.hold(key, amount, opts?.ceiling);
        const release = () => ceiling.settle(key, "failed", opts?.ceiling);
        let sentBlock: bigint;
        try {
          await o.beforeSend?.();
          await o.beforeRefund?.(amount);
          // Read before the bytes exist: a nonce used at or before this block is not this refund's (nonceUser).
          sentBlock = await raw.getBlockNumber({ cacheTime: 0 });
        } catch (e) {
          release();
          throw e;
        }
        const hook: RefundHook = {
          to: getAddress(to), value: amount, sent: null, sentNonce: null,
          onSent: (hash, nonce) => opts?.onSent?.(hash, nonce, String(sentBlock)),
        };
        let returned: Hex | null = null;
        try {
          returned = (await instrumented.refunding(hook, () =>
            owner.wallet.writeContract({ address: ctx.usdc, abi: erc20Abi, functionName: "transfer", args: [hook.to, amount], account: owner.account, chain: ctx.chain } as never),
          )) as Hex;
        } catch (e) {
          // Nothing reached the node (refused, gas estimate, the durable record failed): nothing moved.
          if (!hook.sent) {
            release();
            return { outcome: "failed", txHash: null, nonce: null, reason: `not_sent: ${errorCode(e)}` };
          }
          // The signed bytes went out and the answer was lost: the hash is known, the result is looked up below.
        }
        if (!hook.sent && returned) {
          await opts?.onSent?.(returned, null, String(sentBlock)); // an unguarded owner wallet (tests): the returned hash
          hook.sent = returned;
        }
        const hash = hook.sent!;
        const got = await exactReceipt(ctx.publicClient, raw, hash, ctx.confirmations, { address: owner.account.address, nonce: hook.sentNonce, fromBlock: sentBlock });
        if ("unknown" in got) {
          if (got.unknown === RELAY_REPLACED) {
            release(); // proven: another transaction of the Licensr key holds its nonce, it can never be mined
            return { outcome: "failed", txHash: hash, nonce: hook.sentNonce, reason: "replaced" };
          }
          return { outcome: "unknown", txHash: hash, nonce: hook.sentNonce, reason: got.unknown }; // stays held until a read proves it
        }
        if (!refundMoved(got.receipt, ctx.usdc, owner.account.address, hook.to, amount)) {
          release();
          return { outcome: "failed", txHash: hash, nonce: hook.sentNonce, reason: got.receipt.status === "success" ? "no_transfer" : "reverted" };
        }
        ceiling.settle(key, "completed", opts?.ceiling);
        return { outcome: "completed", txHash: hash, nonce: hook.sentNonce, minedIn: String(got.receipt.blockNumber) };
      });
    },
    async refundOutcome(c) {
      if (!c.txHash) return { outcome: "unknown", txHash: null, nonce: c.nonce, reason: "no hash to read" };
      const st = await finalAt(raw, c.txHash, c.nonce, ctx.licensr, ctx.confirmations, c.sentBlock === null ? null : BigInt(c.sentBlock));
      let out: RefundOutcome;
      if (st.status === "success" && st.receipt)
        out = refundMoved(st.receipt, ctx.usdc, ctx.licensr, getAddress(c.to), c.amount)
          ? { outcome: "completed", txHash: c.txHash, nonce: c.nonce, minedIn: String(st.receipt.blockNumber) }
          : { outcome: "failed", txHash: c.txHash, nonce: c.nonce, reason: "no_transfer" };
      else if (st.status === "reverted") out = { outcome: "failed", txHash: c.txHash, nonce: c.nonce, reason: "reverted" };
      else if (st.status === "dropped") out = { outcome: "failed", txHash: c.txHash, nonce: c.nonce, reason: "replaced" };
      else out = { outcome: "unknown", txHash: c.txHash, nonce: c.nonce, reason: st.unread ?? (st.status === "pending" ? RECEIPT_PENDING : st.status) };
      // Settled by the read: completed is paid, failed (proven) frees its hold under the ceiling; unknown stays held.
      if (c.key) ceiling.settle(c.key, out.outcome, c.ceiling);
      return out;
    },
    refundedTotal: () => ceiling.total(),
    close: o.close,
  };
  return b;
}

const CONTRACTS_DIR = join(import.meta.dir, "../../../../contracts");
export const DEFAULT_FORK_URL = "https://mainnet.base.org";

/**
 * Chain id of the local fork: Base mainnet's state under its own id. Base USDC (FiatTokenV2_2) and every Bloxchain and
 * SpendGuard EIP-712 domain take block.chainid, so whatever an agent signs for the fork (its funding authorization, its
 * payments) is valid on the fork only, never on Base mainnet. Checked at start: the fork's USDC DOMAIN_SEPARATOR must
 * be the domain of this id (readFundingDomain).
 */
export const FORK_CHAIN_ID = 845300001;
export const FORK_NETWORK = `eip155:${FORK_CHAIN_ID}`;
/** Base mainnet's chain definition (formatters, serializers, contracts) under the fork's own id. */
export const forkChain: Chain = { ...base, id: FORK_CHAIN_ID, name: "Base mainnet fork (local, own chain id)" } as Chain;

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
export async function createAnvilForkBackend(
  opts: {
    forkUrl?: string;
    startTimeoutMs?: number;
    receiptTimeoutMs?: number;
    /** Tests only: the transport of the module's clients in front of the fork (fault injection). Default http(rpcUrl). */
    transport?: (rpcUrl: string) => Transport;
    /** Ceiling of refunds in minimal units (its account kept by the caller's store); none by default on the fork (test USDC). */
    refundCap?: bigint;
  } = {},
): Promise<SpendBackend> {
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
    const args = ["--fork-url", forkUrl, "--chain-id", String(FORK_CHAIN_ID), "--host", "127.0.0.1", "--port", String(port), "--block-time", "3", "--mixed-mining"];
    child = spawn("anvil", [...args, ...(logFile ? [] : ["--silent"])], {
      stdio: ["ignore", logFile ? openSync(logFile, "a") : "ignore", "pipe"],
    });
    // Anvil may echo the fork URL (a provider key in its path): never let it into an error message.
    const label = publicRpcLabel(forkUrl);
    child.stderr?.on("data", (d) => (stderr = (stderr + String(d)).split(forkUrl).join(label).slice(-2000)));
    process.on("exit", killOnExit);

    const client = createPublicClient({ chain: forkChain, transport: http(rpcUrl, { retryCount: 0, timeout: 120_000 }) });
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
    const wallet = createWalletClient({ chain: forkChain, transport: http(rpcUrl), account: licensr });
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

    // The module resolves the Bloxchain catalog by chain id, so its context is made for Base mainnet (the fork has
    // Base's factory and implementation at the same addresses) and then moved to the fork's own chain: every client
    // and wallet of the module is rebuilt on forkChain, so the module signs and sends with the fork's id.
    const baseCtx = createSpendContext({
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
    const transport = opts.transport ? opts.transport(rpcUrl) : http(rpcUrl);
    const onFork = (account: unknown) => createWalletClient({ chain: forkChain, transport, account: account as never, pollingInterval: 50 }) as never;
    const ctx: SpendContext = {
      ...baseCtx,
      chain: forkChain as never,
      publicClient: createPublicClient({ chain: forkChain, transport, pollingInterval: 50 }) as never,
      broadcasterWallet: onFork(baseCtx.broadcaster),
      owner: baseCtx.owner && { ...baseCtx.owner, wallet: onFork(baseCtx.owner.account) },
    };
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
    // A refund is paid from the Licensr key's own USDC (the Account's remainder stays on the Account): on the fork the
    // key gets test USDC for it when it holds less.
    const beforeRefund = async (amount: bigint) => {
      const held = await client.readContract({ address: BASE_USDC, abi: erc20Abi, functionName: "balanceOf", args: [licensr.address] });
      if (held < amount) await anvil("anvil_dealERC20", [licensr.address, BASE_USDC, toHex(amount)]);
    };
    // Throws unless the fork's USDC computes its domain from the fork's own chain id (no signature valid on mainnet).
    const fundingDomain = await readFundingDomain(client as never, BASE_USDC, FORK_CHAIN_ID);
    return chainBackend({
      kind: "anvil-fork",
      ctx,
      receiptTimeoutMs,
      network: FORK_NETWORK,
      rpcUrl,
      fundingDomain,
      faucet,
      beforeSend,
      beforeRefund,
      refundCap: opts.refundCap ?? null,
      close,
      info: {
        backend: "anvil-fork",
        chainId: FORK_CHAIN_ID,
        network: FORK_NETWORK,
        forkOf: "base-mainnet",
        chainIdNote: "the fork's own chain id: signatures made for it are not valid on Base mainnet",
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
        refund: "after /done, on the agent's request, from the Licensr key (test USDC dealt to it on the fork)",
        keys: "throwaway, generated in memory for this run",
      },
    });
  } catch (e) {
    await close();
    throw e;
  }
}

export const LIVE_CONFIRMATION = "I understand this sends real transactions";

/**
 * Live onchain is off in code until the review items in the README (section «Live выключен») are closed and a Base
 * Sepolia run passes. Only a change of this constant turns it on: no flag, confirmation phrase or environment variable.
 */
export const LIVE_ONCHAIN_ENABLED: boolean = false;
export const LIVE_DISABLED = "live_disabled";
export const LIVE_DISABLED_REASON =
  "live onchain is disabled until the review items in services/agent-check/README.md#live-выключен are closed and a Base Sepolia run passes";

/** Throws LIVE_DISABLED while live onchain is off (LIVE_ONCHAIN_ENABLED). */
export function assertLiveEnabled(): void {
  if (!LIVE_ONCHAIN_ENABLED) throw new BackendError(LIVE_DISABLED, LIVE_DISABLED_REASON);
}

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
  assertLiveEnabled(); // first, before any setting is read: neither the network flag nor the phrase turns live on
  return buildLiveBackend(env);
}

/**
 * The live wiring itself, checked by tests against a fake node. Not a way to run live: that is createLiveBackend, and
 * the sandbox refuses /fund and /refund on a live backend while live onchain is off.
 */
export async function buildLiveBackend(env: NodeJS.ProcessEnv): Promise<SpendBackend> {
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
  const chainId = await ctx.publicClient.getChainId().catch((e: unknown) => {
    throw new BackendError("live_rpc_unreachable", `SPEND_RPC_URL did not answer eth_chainId (${errorCode(e)})`);
  });
  if (chainId !== net.chain.id) throw new BackendError("live_config", `SPEND_RPC_URL is chain ${chainId}, expected ${net.chain.id} (${name})`);
  const fundingDomain = await readFundingDomain(ctx.publicClient, ctx.usdc, chainId);
  const refundCap = liveRefundCap(env.ONCHAIN_LIVE_REFUND_CAP);
  return chainBackend({
    kind: "live",
    ctx,
    receiptTimeoutMs,
    network: net.network,
    rpcUrl: cfg.rpcUrl,
    fundingDomain,
    refundCap,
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
      refund: "after /done, on the agent's request, real USDC from the Licensr key, at most refundCap per sandbox data folder (refund-ceiling.json)",
      refundCap: String(refundCap),
    },
  });
}

/** ONCHAIN_LIVE_REFUND_CAP: the live ceiling of refunds in USDC minimal units (default and hard limit 1 USDC), counted per sandbox data folder. */
export function liveRefundCap(v: string | undefined): bigint {
  if (v === undefined || v === "") return DEFAULT_LIVE_REFUND_CAP;
  if (!/^\d{1,18}$/.test(v)) throw new BackendError("live_config", "ONCHAIN_LIVE_REFUND_CAP must be a whole number of USDC minimal units (6 decimals)");
  const cap = BigInt(v);
  // The owner's decision: at most 1 USDC of refunds. The setting only lowers it.
  if (cap > DEFAULT_LIVE_REFUND_CAP) throw new BackendError("live_config", `ONCHAIN_LIVE_REFUND_CAP ${cap} is above the hard limit ${DEFAULT_LIVE_REFUND_CAP} (1 USDC); it can only lower it`);
  return cap;
}

export type BackendChoice = "auto" | "anvil" | "simulator" | "live";

export function parseBackendChoice(v: unknown = "auto"): BackendChoice {
  if (v === "auto" || v === "anvil" || v === "simulator" || v === "live") return v;
  throw new Error(`onchain backend must be auto, anvil, simulator or live (got ${JSON.stringify(v)})`);
}

/** auto: the fork when it starts, otherwise the simulator with the reason in its journal description. */
export async function createSpendBackend(choice: BackendChoice, opts: { forkUrl?: string } = {}): Promise<SpendBackend> {
  if (choice === "simulator") return createSimulatorBackend();
  // An explicit choice fails loudly, but with a code only: a viem error message carries the RPC URL and its key.
  const started = (e: unknown): never => {
    throw e instanceof BackendError ? e : new BackendError("backend_start_failed", `${choice} backend did not start (${errorCode(e)})`);
  };
  if (choice === "anvil") return createAnvilForkBackend(opts).catch(started);
  if (choice === "live") return createLiveBackend().catch(started);
  try {
    return await createAnvilForkBackend(opts);
  } catch (e) {
    return createSimulatorBackend({ fallbackFrom: "anvil-fork", fallbackReason: errorCode(e) });
  }
}
