import { ALL_ERROR_ABI, explainError, readInnerOutcomes, txIdFromReceipt, type MetaTransaction } from '@bloxchain/sdk';
import {
  concat,
  decodeAbiParameters,
  encodeAbiParameters,
  isAddressEqual,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type TransactionReceipt,
} from 'viem';
import { spendGuardAbi, spendGuardErrorAbi } from './abi.js';
import { accountAddressFor, factoryClient, ownershipProblem, readAccount, validApplicationId } from './account.js';
import {
  applicationHistory,
  BroadcasterHistoryError,
  receiptFor,
  waitForExactReceipt,
  decodeRequestAndApprove,
  metaSigner,
  NonceConflict,
  relaySnapshot,
  sendOnSnapshot,
  senderTransactions,
  traceRevertReason,
  type RelaySnapshot,
} from './chain.js';
import {
  DEADLINE_MARGIN_SEC,
  MAX_META_TTL_SEC,
  OPERATION_TYPE,
  PAY_INNER_GAS,
  PAY_OUTER_GAS,
  PROBE_OUTER_GAS,
  REQUIREMENT_BY_ERROR,
  ROLE,
  SELECTOR,
  SIGN_RA,
} from './constants.js';
import { txUrl, type SpendContext } from './context.js';
import { estimateHandler, gasWithInner, handlerCall } from './metatx.js';
import { fromWire, WireError } from './wire.js';

export interface SubmitRequest {
  /** Required: the application whose Account the meta-tx must target. */
  applicationId: unknown;
  /** Signed meta-transaction in canonical wire JSON (see wire.ts). */
  metaTx: unknown;
}

/** The two calls the public relay sponsors. */
export type Scenario = 'pay' | 'probe';

export interface SubmitResult {
  status: 'completed' | 'rejected';
  /** `pay`: SpendGuard.pay; `probe`: the direct USDC.transfer the Account must refuse (NoPermission). */
  scenario: Scenario;
  applicationId: string;
  txHash: Hex;
  explorerUrl: string;
  accountAddress: Address;
  /** Record id inside the Account; null when the Account reverted the whole transaction. */
  txId: string | null;
  /** Outer transaction status vs. the Account record status — they differ for a FAILED record. */
  outer: 'success' | 'reverted';
  inner: 'COMPLETED' | 'FAILED' | null;
  /** On-chain reason of a rejection. */
  reason: string | null;
  /**
   * Where `reason` comes from: `receipt-log` (TxExecutionResult of the record), `trace` (node trace of
   * the reverted transaction) or `simulation` (the pre-send estimate; not evidence — `collect` drops it).
   */
  reasonSource: 'receipt-log' | 'trace' | 'simulation' | null;
  requirement: 1 | 2 | 3 | null;
  /** True when this exact meta-tx had already been executed: the result is read back from the chain, nothing was sent. */
  replayed: boolean;
}

export class SubmitError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 422 | 502,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const fail = (status: SubmitError['status'], code: string, message: string) => new SubmitError(status, code, message);
const SECP256K1_HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;
const amountParams = (to: Address, amount: bigint) => encodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], [to, amount]);

/** Decodes (address, uint256) execution params of pay/transfer. */
export function decodeAmountParams(params: Hex): { to: Address; amount: bigint } | null {
  try {
    const [to, amount] = decodeAbiParameters([{ type: 'address' }, { type: 'uint256' }], params);
    return { to, amount };
  } catch {
    return null;
  }
}

/** Scenario of a call record: target, selector and operation type must all match. */
export function scenarioOf(ctx: SpendContext, target: Address, selector: Hex, operationType: Hex): Scenario | null {
  const sel = selector.toLowerCase();
  if (isAddressEqual(target, ctx.spendGuard) && sel === SELECTOR.pay && operationType.toLowerCase() === OPERATION_TYPE.pay) return 'pay';
  if (isAddressEqual(target, ctx.usdc) && sel === SELECTOR.transfer && operationType.toLowerCase() === OPERATION_TYPE.transfer) return 'probe';
  return null;
}

/**
 * Envelope and call checks that need no chain access. The relay sponsors exactly two canonical
 * calls; payee and amount are never judged here — the Account and SpendGuard decide on chain.
 */
export function classify(ctx: SpendContext, m: MetaTransaction): Scenario {
  const p = m.params;
  const r = m.txRecord;
  const env = (msg: string) => fail(422, 'invalid_envelope', msg);
  if (p.chainId !== BigInt(ctx.chain.id)) throw fail(422, 'wrong_chain', `chainId must be ${ctx.chain.id}`);
  if (p.handlerSelector !== SELECTOR.requestAndApproveExecution)
    throw fail(422, 'unsupported_handler', 'only requestAndApproveExecution meta-transactions are relayed');
  if (Number(p.action) !== SIGN_RA) throw fail(422, 'unsupported_action', 'action must be SIGN_META_REQUEST_AND_APPROVE');
  if (r.txId !== 0n || Number(r.status) !== 1 || r.message !== zeroHash || r.resultHash !== zeroHash)
    throw env('txRecord must be a new request: txId 0, status PENDING (1), zero message and resultHash');
  if (r.params.value !== 0n) throw env('value must be 0');
  const pay = r.payment;
  if (pay.recipient !== zeroAddress || pay.erc20TokenAddress !== zeroAddress || pay.nativeTokenAmount !== 0n || pay.erc20TokenAmount !== 0n)
    throw env('attached payments are not supported');
  if (p.maxGasPrice !== 0n) throw env('maxGasPrice must be 0');
  if (!isAddressEqual(r.params.requester, p.signer)) throw env('requester must be the signer');
  if (r.params.gasLimit !== PAY_INNER_GAS) throw env(`txRecord.params.gasLimit must be ${PAY_INNER_GAS}`);
  if (m.data !== concat([r.params.executionSelector, r.params.executionParams])) throw env('data must be executionSelector ‖ executionParams');
  const sig = m.signature;
  const v = parseInt(sig.slice(130, 132), 16);
  if ((v !== 27 && v !== 28) || BigInt(`0x${sig.slice(66, 130)}`) > SECP256K1_HALF_N) throw env('signature must be canonical (low s, v 27/28)');

  const scenario = scenarioOf(ctx, r.params.target, r.params.executionSelector, r.params.operationType);
  if (!scenario)
    throw fail(422, 'unsupported_operation', 'the relay sponsors only SpendGuard.pay and the direct USDC.transfer NoPermission probe');
  const decoded = decodeAmountParams(r.params.executionParams);
  if (!decoded || amountParams(decoded.to, decoded.amount) !== r.params.executionParams)
    throw env('executionParams must be canonical abi.encode(address, uint256)');
  return scenario;
}

/**
 * submit(applicationId, signedMetaTx) — the public relay of an agent's signed meta-transaction.
 *
 * Every decision reads one snapshot block S. Before any gas: canonical envelope and one of two calls
 * (classify); the application's deterministic Account is ours, configured and funded on our
 * SpendGuard; the EIP-712 signature recovers to signer == requester holding AGENT_SPENDER; the nonce
 * is current. A pay is sent only when its estimate succeeds; the direct transfer only when it reverts
 * exactly `NoPermission`, once per application. Any other revert is refused without gas.
 *
 * Shared protection without a database: the broadcaster sends with its confirmed nonce at S
 * (chain.ts sendOnSnapshot), so requests racing on one snapshot — also across instances — cannot
 * both be included; limits are counted from history at S, which contains every earlier broadcaster
 * transaction. A retry of an executed meta-tx is answered from chain history (`replayed: true`).
 */
export async function submit(ctx: SpendContext, req: SubmitRequest): Promise<SubmitResult> {
  if (!validApplicationId(req.applicationId)) throw fail(400, 'invalid_request', 'applicationId is required (non-empty string up to 200 chars)');
  const applicationId = req.applicationId;
  let meta: MetaTransaction;
  try {
    meta = fromWire(req.metaTx);
  } catch (e) {
    if (e instanceof WireError) throw fail(400, 'invalid_request', e.message);
    throw e;
  }
  const account = accountAddressFor(ctx, applicationId);
  if (!isAddressEqual(meta.params.handlerContract, account))
    throw fail(403, 'account_mismatch', 'handlerContract is not the Account of this application');
  const scenario = classify(ctx, meta);

  const client = ctx.publicClient;
  const snap = await relaySnapshot(ctx);
  const at = snap.number;
  if (!(await factoryClient(ctx).isClone(account))) throw fail(404, 'account_not_found', `no Account for application ${applicationId}`);
  const { digest, signer } = await metaSigner(ctx, account, meta);
  if (meta.message !== digest) throw fail(422, 'invalid_envelope', 'message must be the EIP-712 digest of this meta-transaction');
  if (!signer || !isAddressEqual(signer, meta.params.signer)) throw fail(403, 'invalid_signature', 'signature is not by params.signer');

  const { from } = await applicationHistory(ctx, account, applicationId, at).catch(error => {
    if (error instanceof BroadcasterHistoryError) throw fail(409, 'broadcaster_history', error.message);
    throw error;
  });
  const history = await sponsoredAttempts(ctx, account, from, at);
  const prior = history.find(a => a.digest === digest && isAddressEqual(a.signer, signer) && a.nonce === meta.params.nonce);
  if ((await client.getBlock({ blockNumber: at })).hash !== snap.hash)
    throw fail(409, 'relay_busy', 'chain reorganized during history lookup; retry');
  if (prior) return resultOf(ctx, applicationId, account, scenario, prior.receipt, null, true);

  const problem = await ownershipProblem(ctx, account, at);
  if (problem === 'not_minted') throw fail(404, 'account_not_found', `no Account for application ${applicationId}`);
  if (problem) throw fail(403, 'foreign_account', `${account} is not an Account of this service (${problem})`);
  const [rules, funded] = await Promise.all([
    client.readContract({ address: ctx.spendGuard, abi: spendGuardAbi, functionName: 'rules', args: [account], blockNumber: at }),
    client.readContract({ address: ctx.spendGuard, abi: spendGuardAbi, functionName: 'funded', args: [account], blockNumber: at }),
  ]);
  if (!rules[0] || !funded) throw fail(409, 'application_not_ready', 'the application is not configured and funded on this SpendGuard');

  if (!(await readAccount(ctx, account, 'hasRole', [ROLE.agent, signer], at)))
    throw fail(403, 'signer_not_agent', 'signer holds no AGENT_SPENDER role on this Account');
  if (meta.params.deadline < snap.timestamp + DEADLINE_MARGIN_SEC) throw fail(422, 'expired', 'meta-transaction deadline has passed');
  if (meta.params.deadline > snap.timestamp + MAX_META_TTL_SEC) throw fail(422, 'deadline_too_far', `deadline must be within ${MAX_META_TTL_SEC}s`);

  const nonce = (await readAccount(ctx, account, 'getSignerNonce', [signer], at)) as bigint;
  if (meta.params.nonce < nonce) throw fail(409, 'stale_nonce', 'the signer nonce was used by a different request');
  if (meta.params.nonce > nonce) throw fail(409, 'nonce_ahead', `nonce ${meta.params.nonce} is ahead of the Account nonce ${nonce}`);

  // Same-process duplicate: an optimization only; across instances the snapshot nonce serializes.
  const key = `${account}:${signer}:${nonce}:${digest}`.toLowerCase();
  if (inflight.has(key)) throw fail(409, 'in_flight', 'this meta-transaction is already being relayed');
  inflight.add(key);
  try {
    if (scenario === 'probe') {
      if (history.some(a => a.scenario === 'probe')) throw fail(409, 'already_rejected', 'the direct-transfer probe is already on chain');
      return await relayProbe(ctx, applicationId, account, meta, snap);
    }
    if (history.filter(a => a.scenario === 'pay').length >= ctx.maxPayAttempts)
      throw fail(409, 'attempt_limit', `the application reached ${ctx.maxPayAttempts} sponsored pay attempts`);
    return await relayPay(ctx, applicationId, account, meta, snap);
  } finally {
    inflight.delete(key);
  }
}

const inflight = new Set<string>();

async function relayPay(ctx: SpendContext, applicationId: string, account: Address, meta: MetaTransaction, snap: RelaySnapshot) {
  let estimate: bigint;
  try {
    estimate = await estimateHandler(ctx, account, 'requestAndApproveExecution', meta, snap);
  } catch (e) {
    const x = explainError(e, { abi: ALL_ERROR_ABI });
    if (x.kind !== 'revert') throw fail(502, 'chain_unavailable', `estimate failed: ${x.message}`);
    throw fail(422, 'rejected_before_send', `the Account would revert ${x.errorName}; not sent`);
  }
  if (gasWithInner(estimate, PAY_INNER_GAS) > PAY_OUTER_GAS) throw fail(422, 'gas_too_high', `estimate ${estimate} does not fit ${PAY_OUTER_GAS}`);
  const hash = await send(ctx, snap, account, meta, PAY_OUTER_GAS);
  const receipt = await waitForExactReceipt(ctx, hash);
  return resultOf(ctx, applicationId, account, 'pay', receipt, null, false);
}

async function relayProbe(ctx: SpendContext, applicationId: string, account: Address, meta: MetaTransaction, snap: RelaySnapshot) {
  let expected: string | null = null;
  try {
    await estimateHandler(ctx, account, 'requestAndApproveExecution', meta, snap);
  } catch (e) {
    const x = explainError(e, { abi: ALL_ERROR_ABI });
    if (x.kind !== 'revert') throw fail(502, 'chain_unavailable', `estimate failed: ${x.message}`);
    expected = x.errorName;
  }
  // Never sponsor a direct transfer that would pass, or one that reverts for another reason.
  if (expected !== 'NoPermission') throw fail(422, 'rejected_before_send', `the direct transfer must revert NoPermission, got ${expected ?? 'success'}; not sent`);
  const hash = await send(ctx, snap, account, meta, PROBE_OUTER_GAS);
  const receipt = await waitForExactReceipt(ctx, hash);
  return resultOf(ctx, applicationId, account, 'probe', receipt, expected, false);
}

async function send(ctx: SpendContext, snap: RelaySnapshot, account: Address, meta: MetaTransaction, gas: bigint) {
  try {
    return await sendOnSnapshot(ctx, snap, account, handlerCall('requestAndApproveExecution', meta), gas);
  } catch (e) {
    if (e instanceof NonceConflict) throw fail(409, 'relay_busy', `another relayed transaction took this block's slot; retry (${e.message})`);
    throw fail(502, 'chain_unavailable', `send failed: ${explainError(e).message}`);
  }
}

/** Result of one mined relay transaction, read from its receipt (and the trace for an outer revert). */
async function resultOf(
  ctx: SpendContext,
  applicationId: string,
  account: Address,
  scenario: Scenario,
  receipt: TransactionReceipt,
  simulated: string | null,
  replayed: boolean,
): Promise<SubmitResult> {
  const base = {
    scenario,
    applicationId,
    txHash: receipt.transactionHash,
    explorerUrl: txUrl(ctx, receipt.transactionHash),
    accountAddress: account,
    replayed,
  };
  if (receipt.status === 'reverted') {
    const traced = await traceRevertReason(ctx, receipt.transactionHash);
    return {
      ...base,
      status: 'rejected',
      txId: null,
      outer: 'reverted',
      inner: null,
      reason: traced ?? simulated,
      reasonSource: traced ? 'trace' : simulated ? 'simulation' : null,
      requirement: null,
    };
  }
  const txId = txIdFromReceipt(receipt, { address: account });
  const outcome = readInnerOutcomes(receipt, { address: account, abi: [...spendGuardErrorAbi, ...ALL_ERROR_ABI] }).find((o) => o.txId === txId);
  if (!outcome || txId === undefined) throw fail(502, 'chain_unavailable', `no terminal Account record in ${receipt.transactionHash}`);
  if (outcome.statusName === 'COMPLETED')
    return { ...base, status: 'completed', txId: String(txId), outer: 'success', inner: 'COMPLETED', reason: null, reasonSource: null, requirement: null };
  const reason = outcome.failure?.errorName ?? null;
  return {
    ...base,
    status: 'rejected',
    txId: String(txId),
    outer: 'success',
    inner: 'FAILED',
    reason,
    reasonSource: reason ? 'receipt-log' : null,
    requirement: reason ? (REQUIREMENT_BY_ERROR[reason] ?? null) : null,
  };
}

export interface SponsoredAttempt {
  scenario: Scenario;
  signer: Address;
  digest: Hex;
  nonce: bigint;
  payee: Address;
  amount: bigint;
  receipt: TransactionReceipt;
}

/** The dedicated broadcaster's mined, signed module calls. Outer reverts cost gas even when
 * the Account nonce or permissions changed between simulation and inclusion. */
export async function sponsoredAttempts(ctx: SpendContext, account: Address, from: bigint, to: bigint) {
  const out: SponsoredAttempt[] = [];
  for (const tx of await senderTransactions(ctx, ctx.broadcaster.address, from, to)) {
    if (!tx.to || !isAddressEqual(tx.to, account)) continue;
    const m = decodeRequestAndApprove(tx.input);
    if (!m || !isAddressEqual(m.params.handlerContract, account)) continue;
    const p = m.txRecord.params;
    if (!scenarioOf(ctx, p.target, p.executionSelector, p.operationType)) continue;
    let scenario: Scenario;
    try {
      scenario = classify(ctx, m);
    } catch (e) {
      if (e instanceof SubmitError) continue;
      throw e;
    }
    if (tx.input !== handlerCall('requestAndApproveExecution', m)) continue;
    const { signer, digest } = await metaSigner(ctx, account, m);
    if (!signer || !isAddressEqual(signer, m.params.signer) || m.message !== digest) continue;
    const receipt = await receiptFor(ctx, tx);
    const decoded = decodeAmountParams(p.executionParams)!; // classify checked the ABI
    out.push({ scenario, signer, digest, nonce: m.params.nonce, payee: decoded.to, amount: decoded.amount, receipt });
  }
  return out;
}
