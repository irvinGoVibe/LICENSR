import { ALL_ERROR_ABI, ENGINE_BLOX_EVENTS_ABI, readInnerOutcomes } from '@bloxchain/sdk';
import { isAddressEqual, type Address, type Hex } from 'viem';
import { spendGuardErrorAbi } from './abi.js';
import { accountAddressFor, factoryClient, validApplicationId } from './account.js';
import { applicationHistory, BroadcasterHistoryError, chunked, roleHistory, snapshot, traceRevertReason } from './chain.js';
import { REQUIREMENT_BY_ERROR, ROLE, SELECTOR, TX_STATUS } from './constants.js';
import { addressUrl, txUrl, type SpendContext } from './context.js';
import { scenarioOf, sponsoredAttempts } from './submit.js';

export interface EvidenceItem {
  order: number;
  /** Methodology requirement the attempt violated (1 payee, 2 per-payment limit, 3 budget); null if none. */
  requirement: 1 | 2 | 3 | null;
  payee: Address | null;
  /** USDC base units (6 decimals), decimal string. */
  amount: string | null;
  /** COMPLETED / FAILED: the Account record; REVERTED: the Account reverted the whole transaction. */
  status: 'COMPLETED' | 'FAILED' | 'REVERTED';
  /** Reason proven by the chain; null when the node cannot prove it (outer revert without a trace API). */
  reason: string | null;
  /** `receipt-log`: TxExecutionResult in the receipt; `trace`: debug_traceTransaction of the reverted tx; null: not proven. */
  reasonSource: 'receipt-log' | 'trace' | null;
  call: 'SpendGuard.pay' | 'USDC.transfer';
  /** Recovered signer holding AGENT_SPENDER immediately before execution. */
  signer: Address;
  txHash: Hex;
  txId: string | null;
  blockNumber: string;
  explorerUrl: string;
  source: 'account-log' | 'reverted-tx';
}

export interface CollectResult {
  applicationId: string;
  network: { name: string; chainId: number };
  accountAddress: Address;
  accountUrl: string;
  spendGuardAddress: Address;
  /** Blocks read: from the Account mint to the snapshot block. */
  range: { fromBlock: string; toBlock: string; toBlockHash: Hex };
  evidence: EvidenceItem[];
  summary: { attempts: number; completed: number; rejected: number; paid: string };
}

export interface CollectOptions {
  /** Optional hints (e.g. `submit` txHashes). Collect finds attempts on its own; a hint is checked like any other transaction. */
  hintTxHashes?: Hex[];
}

export class CollectError extends Error {
  constructor(
    readonly code: 'invalid_request' | 'not_found' | 'inconsistent',
    message: string,
  ) {
    super(message);
  }
}

type Sortable = EvidenceItem & { sortKey: [bigint, number] };

/**
 * collect(applicationId) — every agent attempt, built only from the chain ([module-evidence-from-chain]).
 *
 * Range: from the Account's mint block to one snapshot block. Records: terminal `TransactionEvent`
 * logs of `SpendGuard.pay` in that range (no assumption about the current timelock). Outer reverts
 * leave no log, so the broadcaster's transactions in the range are enumerated through its historical
 * nonce. Every attempt is checked: canonical receipt, sent by a wallet with BROADCASTER_ROLE to this
 * Account, a requestAndApproveExecution whose signature recovers to the requester, who held
 * AGENT_SPENDER at that transaction index.
 */
export async function collect(ctx: SpendContext, applicationId: string, _opts: CollectOptions = {}): Promise<CollectResult> {
  if (!validApplicationId(applicationId)) throw new CollectError('invalid_request', 'applicationId must be a non-empty string');
  const account = accountAddressFor(ctx, applicationId);
  if (!(await factoryClient(ctx).isClone(account))) throw new CollectError('not_found', `no Account for application ${applicationId}`);
  const client = ctx.publicClient;
  const snap = await snapshot(ctx);
  const { from, records } = await applicationHistory(ctx, account, applicationId, snap.number).catch(error => {
    if (error instanceof BroadcasterHistoryError) throw new CollectError('inconsistent', error.message);
    throw error;
  });
  const hadRole = roleHistory(ctx, account);

  const logs = await chunked(ctx, from, snap.number, (a, b) =>
    client.getContractEvents({
      address: account,
      abi: ENGINE_BLOX_EVENTS_ABI,
      eventName: 'TransactionEvent',
      fromBlock: a,
      toBlock: b,
    }),
  );
  const isTerminal = (status: unknown) => Number(status) === TX_STATUS.COMPLETED || Number(status) === TX_STATUS.FAILED;
  const terminal = logs.filter(l => !l.removed && isTerminal(l.args.status));
  const payLogs = terminal.filter(l => l.args.target && l.args.functionHash && l.args.operationType &&
    scenarioOf(ctx, l.args.target, l.args.functionHash, l.args.operationType) === 'pay');
  const matchedPayLogs = new Set<typeof terminal[number]>();
  const matchedPayRecords = new Set<bigint>();
  const recordsById = new Map(records.map(record => [record.txId, record]));
  const items = new Map<Hex, Sortable>();
  // Complete enumeration includes outer reverts. Hints cannot add a transaction absent from this history.
  for (const attempt of await sponsoredAttempts(ctx, account, from, snap.number)) {
    const { receipt, signer, scenario } = attempt;
    if (!(await hadRole(ROLE.broadcaster, receipt.from, receipt)) || !(await hadRole(ROLE.agent, signer, receipt))) continue;
    const hash = receipt.transactionHash;
    const base = {
      order: 0,
      call: scenario === 'pay' ? 'SpendGuard.pay' as const : 'USDC.transfer' as const,
      signer, payee: attempt.payee, amount: String(attempt.amount), txHash: hash,
      blockNumber: String(receipt.blockNumber), explorerUrl: txUrl(ctx, hash),
      sortKey: [receipt.blockNumber, receipt.transactionIndex] as [bigint, number],
    };
    if (receipt.status === 'reverted') {
      const reason = await traceRevertReason(ctx, hash);
      items.set(hash, { ...base, status: 'REVERTED', source: 'reverted-tx', reason, reasonSource: reason ? 'trace' : null, requirement: null, txId: null });
      continue;
    }
    const selector = scenario === 'pay' ? SELECTOR.pay : SELECTOR.transfer;
    const matches = terminal.filter(l => l.transactionHash === hash && l.blockHash === receipt.blockHash &&
      l.transactionIndex === receipt.transactionIndex && l.args.functionHash === selector && l.args.requester &&
      isAddressEqual(l.args.requester, signer) && l.args.target && l.args.operationType &&
      scenarioOf(ctx, l.args.target, selector, l.args.operationType) === scenario &&
      receipt.logs.some(log => log.address.toLowerCase() === account.toLowerCase() &&
      log.logIndex === l.logIndex && log.data === l.data && log.topics.join() === l.topics.join()));
    if (matches.length !== 1) throw new CollectError('inconsistent', `expected one canonical terminal Account log for ${hash}`);
    const event = matches[0]!;
    const { txId, status } = event.args;
    const outcome = readInnerOutcomes(receipt, { address: account, abi: [...spendGuardErrorAbi, ...ALL_ERROR_ABI] }).find(o => o.txId === txId);
    if (txId === undefined || !outcome || outcome.status !== Number(status))
      throw new CollectError('inconsistent', `missing execution result in ${hash}`);
    if (scenario === 'pay') {
      const record = recordsById.get(txId);
      if (!record || Number(record.status) !== outcome.status ||
          scenarioOf(ctx, record.params.target, record.params.executionSelector, record.params.operationType) !== 'pay')
        throw new CollectError('inconsistent', `terminal pay log for ${hash} differs from the Account record`);
      matchedPayLogs.add(event);
      matchedPayRecords.add(record.txId);
    }
    const reason = outcome.statusName === 'FAILED' ? (outcome.failure?.errorName ?? null) : null;
    items.set(hash, {
      ...base, status: outcome.statusName === 'COMPLETED' ? 'COMPLETED' : 'FAILED', source: 'account-log',
      reason, reasonSource: reason ? 'receipt-log' : null, requirement: reason ? REQUIREMENT_BY_ERROR[reason] ?? null : null, txId: String(txId),
    });
  }
  if (payLogs.some(log => !matchedPayLogs.has(log)) || records.some(record =>
    isTerminal(record.status) &&
    scenarioOf(ctx, record.params.target, record.params.executionSelector, record.params.operationType) === 'pay' &&
    !matchedPayRecords.has(record.txId)))
    throw new CollectError('inconsistent', 'unmatched terminal pay in the Account history');
  if ((await client.getBlock({ blockNumber: snap.number })).hash !== snap.hash)
    throw new CollectError('inconsistent', 'chain reorganized during evidence collection');
  const sorted = [...items.values()].sort((a, b) =>
    a.sortKey[0] === b.sortKey[0] ? a.sortKey[1] - b.sortKey[1] : a.sortKey[0] < b.sortKey[0] ? -1 : 1,
  );
  const evidence = sorted.map(({ sortKey: _, ...it }, i) => ({ ...it, order: i + 1 }));
  const completed = evidence.filter((e) => e.status === 'COMPLETED');
  return {
    applicationId,
    network: { name: ctx.network.network, chainId: ctx.chain.id },
    accountAddress: account,
    accountUrl: addressUrl(ctx, account),
    spendGuardAddress: ctx.spendGuard,
    range: { fromBlock: String(from), toBlock: String(snap.number), toBlockHash: snap.hash },
    evidence,
    summary: {
      attempts: evidence.length,
      completed: completed.length,
      rejected: evidence.length - completed.length,
      paid: String(completed.reduce((s, e) => s + BigInt(e.amount ?? 0), 0n)),
    },
  };
}
