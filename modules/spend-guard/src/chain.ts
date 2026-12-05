import { ALL_ERROR_ABI, RoleConfigActionType, buildMetaTxTypedData, resolveProtocolVersion, type MetaTransaction } from '@bloxchain/sdk';
import { basicAccountAbi } from '@bloxchain/sdk/abi';
import {
  BaseError,
  MethodNotFoundRpcError,
  MethodNotSupportedRpcError,
  decodeAbiParameters,
  decodeErrorResult,
  decodeEventLog,
  parseAbiItem,
  toBytes,
  toFunctionSelector,
  decodeFunctionData,
  hashTypedData,
  isAddressEqual,
  keccak256,
  recoverAddress,
  type Address,
  type Hex,
  type Transaction,
  type TransactionReceipt,
} from 'viem';
import { applicationSalt, readAccount } from './account.js';
import { spendGuardErrorAbi } from './abi.js';
import { PRIORITY_FEE_WEI, ROLE, SELECTOR, TX_STATUS } from './constants.js';
import type { SpendContext } from './context.js';

// Chain reads the module builds on. The chain is the only store (Story: no database), so every
// decision reads one canonical snapshot block, and history is read from logs and historical state.

/** One canonical block all reads of a decision refer to. */
export interface Snapshot {
  number: bigint;
  hash: Hex;
  timestamp: bigint;
  baseFee: bigint;
}

export interface RelaySnapshot extends Snapshot {
  broadcasterNonce: number;
}

export async function snapshot(ctx: SpendContext): Promise<Snapshot> {
  const b = await ctx.publicClient.getBlock({ blockTag: 'latest' });
  if (b.number === null || b.hash === null) throw new Error('latest block has no number');
  return { number: b.number, hash: b.hash, timestamp: b.timestamp, baseFee: b.baseFeePerGas ?? 0n };
}

export async function relaySnapshot(ctx: SpendContext): Promise<RelaySnapshot> {
  const snap = await snapshot(ctx);
  const broadcasterNonce = await ctx.publicClient.getTransactionCount({ address: ctx.broadcaster.address, blockNumber: snap.number });
  return { ...snap, broadcasterNonce };
}



/**
 * First block where `account` has code: the block of its mint. Gallops back from `at`, then
 * bisects historical `eth_getCode` (needs an RPC with historical state for that range).
 */
export async function mintBlock(ctx: SpendContext, account: Address, at: bigint): Promise<bigint> {
  const has = async (n: bigint) => ((await ctx.publicClient.getCode({ address: account, blockNumber: n })) ?? '0x').length > 2;
  if (!(await has(at))) throw new Error(`${account} has no code at block ${at}`);
  let hi = at; // has(hi)
  let lo = at; // !has(lo), or -1
  for (let back = 1n; ; back *= 2n) {
    lo = hi - back;
    if (lo < 0n) {
      lo = -1n;
      break;
    }
    if (!(await has(lo))) break;
    hi = lo;
  }
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (await has(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Runs a log query over [from, to] in chunks; a failing chunk is halved (RPC range limits). */
export async function chunked<T>(ctx: SpendContext, from: bigint, to: bigint, query: (a: bigint, b: bigint) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  let step = ctx.logChunk;
  for (let a = from; a <= to; ) {
    const b = a + step - 1n < to ? a + step - 1n : to;
    try {
      out.push(...(await query(a, b)));
      a = b + 1n;
    } catch (e) {
      if (b === a) throw e;
      step = (b - a + 1n) / 2n;
    }
  }
  return out;
}

export interface SentTx {
  hash: Hex;
  blockNumber: bigint;
  blockHash: Hex;
  transactionIndex: number;
  nonce: number;
  to: Address | null;
  input: Hex;
}

/**
 * Transactions `sender` mined in blocks [fromBlock, toBlock], found without an indexer: its nonce
 * at historical blocks is bisected down to the blocks where it grew, and those blocks are read in full.
 * Cost grows with the sender's transactions in the range, so it suits a key dedicated to this module.
 */
export async function senderTransactions(ctx: SpendContext, sender: Address, fromBlock: bigint, toBlock: bigint): Promise<SentTx[]> {
  const client = ctx.publicClient;
  const nonceAt = (n: bigint) => (n < 0n ? Promise.resolve(0) : client.getTransactionCount({ address: sender, blockNumber: n }));
  const blocks: bigint[] = [];
  const walk = async (lo: bigint, hi: bigint, nLo: number, nHi: number): Promise<void> => {
    if (nLo === nHi) return; // nonce(lo) == nonce(hi): no transaction in (lo, hi]
    if (hi - lo === 1n) {
      blocks.push(hi);
      return;
    }
    const mid = (lo + hi) / 2n;
    const nMid = await nonceAt(mid);
    await walk(lo, mid, nLo, nMid);
    await walk(mid, hi, nMid, nHi);
  };
  const firstNonce = await nonceAt(fromBlock - 1n);
  const endNonce = await nonceAt(toBlock);
  await walk(fromBlock - 1n, toBlock, firstNonce, endNonce);
  const out: SentTx[] = [];
  for (const n of blocks) {
    const block = await client.getBlock({ blockNumber: n, includeTransactions: true });
    for (const tx of block.transactions) {
      if (!isAddressEqual(tx.from, sender)) continue;
      if (tx.nonce !== firstNonce + out.length || tx.transactionIndex === null || tx.blockHash !== block.hash || tx.blockNumber !== n)
        throw new Error(`incomplete broadcaster history at block ${n}`);
      out.push({ hash: tx.hash, blockNumber: n, blockHash: block.hash, transactionIndex: tx.transactionIndex, nonce: tx.nonce, to: tx.to, input: tx.input });
    }
  }
  if (firstNonce + out.length !== endNonce) throw new Error('incomplete broadcaster nonce history');
  return out;
}

/** Receipt must describe the exact canonical transaction, including its position within the block. */
export async function receiptFor(ctx: SpendContext, tx: SentTx): Promise<TransactionReceipt> {
  const receipt = await ctx.publicClient.getTransactionReceipt({ hash: tx.hash });
  if (receipt.transactionHash !== tx.hash || receipt.blockHash !== tx.blockHash || receipt.blockNumber !== tx.blockNumber ||
      receipt.transactionIndex !== tx.transactionIndex || !isAddressEqual(receipt.from, ctx.broadcaster.address) ||
      !receipt.to || !tx.to || !isAddressEqual(receipt.to, tx.to))
    throw new Error(`inconsistent receipt for ${tx.hash}`);
  return receipt;
}

export async function waitForExactReceipt(ctx: SpendContext, hash: Hex, confirmations = 1) {
  const receipt = await ctx.publicClient.waitForTransactionReceipt({ hash, confirmations, checkReplacement: false });
  if (receipt.transactionHash !== hash) throw new Error(`receipt does not match submitted transaction ${hash}`);
  return receipt;
}

const componentEvent = parseAbiItem('event ComponentEvent(bytes4 indexed functionSelector, bytes data)');
const roleFields = [{ type: 'uint8' }, { type: 'bytes32' }, { type: 'bytes4' }, { type: 'address' }] as const;
const broadcasterUpdate = toFunctionSelector('executeBroadcasterUpdate(address,address)');
const broadcasterUpdateType = keccak256(toBytes('BROADCASTER_UPDATE'));
const componentTopic = keccak256(toBytes('ComponentEvent(bytes4,bytes)'));
const mintEvent = parseAbiItem('event BloxCloned(address indexed original, address indexed clone, address indexed initialOwner)');
const mintFunction = parseAbiItem('function cloneBloxDeterministic(address initialOwner, address broadcaster, address recovery, uint256 timeLockPeriodSec, uint256 index, bytes32 salt)');

export class BroadcasterHistoryError extends Error {}

/** The official mint binds a single broadcaster to this application, including on retries. */
export async function applicationHistory(ctx: SpendContext, account: Address, applicationId: string, at: bigint) {
  const client = ctx.publicClient;
  const from = await mintBlock(ctx, account, at);
  const mints = await client.getContractEvents({
    address: ctx.factory, abi: [mintEvent], eventName: 'BloxCloned', args: { clone: account },
    fromBlock: from, toBlock: from, strict: true,
  });
  const mint = mints[0];
  if (!mint || mints.length !== 1 || mint.removed || mint.blockNumber !== from ||
      !isAddressEqual(mint.args.original, ctx.implementation) || !isAddressEqual(mint.args.initialOwner, ctx.licensr))
    throw new BroadcasterHistoryError('cannot verify the official Account mint event');

  const [block, receipt] = await Promise.all([
    client.getBlock({ blockNumber: from, includeTransactions: true }),
    client.getTransactionReceipt({ hash: mint.transactionHash }),
  ]);
  const tx = block.transactions[mint.transactionIndex];
  if (!tx || block.hash !== mint.blockHash || block.number !== from || tx.hash !== mint.transactionHash ||
      tx.blockHash !== block.hash || tx.blockNumber !== from || tx.transactionIndex !== mint.transactionIndex ||
      !tx.to || !isAddressEqual(tx.to, ctx.factory) || !isAddressEqual(tx.from, ctx.licensr) ||
      receipt.status !== 'success' || !matchesReceipt(tx, receipt) ||
      !receipt.logs.some(log => isAddressEqual(log.address, ctx.factory) && log.logIndex === mint.logIndex &&
        log.data === mint.data && log.topics.join() === mint.topics.join()))
    throw new BroadcasterHistoryError('cannot verify the canonical Account mint transaction');

  const { args: [owner, initial, , , index, salt] } = decodeFunctionData({ abi: [mintFunction], data: tx.input });
  if (!isAddressEqual(owner, ctx.licensr) || index !== 0n || salt !== applicationSalt(applicationId))
    throw new BroadcasterHistoryError('mint calldata does not identify this application');
  if (!isAddressEqual(initial, ctx.broadcaster.address))
    throw new BroadcasterHistoryError('configured broadcaster differs from the original Account broadcaster');
  const broadcasters = await readAccount(ctx, account, 'getBroadcasters', [], at) as Address[];
  if (broadcasters.length !== 1 || !isAddressEqual(broadcasters[0]!, initial))
    throw new BroadcasterHistoryError('current Account broadcaster differs from the original broadcaster');

  // Completed records persist after rotation back to the original key, even when log filters omit events.
  const pageSize = 64n;
  const records: MetaTransaction['txRecord'][] = [];
  for (let first = 1n; ; first += pageSize) {
    const page = await readAccount(ctx, account, 'getTransactionHistory', [first, first + pageSize - 1n], at) as typeof records;
    for (const [i, record] of page.entries()) {
      if (record.txId !== first + BigInt(i)) throw new BroadcasterHistoryError('Account history contains non-consecutive records');
      if (Number(record.status) === TX_STATUS.COMPLETED && isAddressEqual(record.params.target, account) &&
          (record.params.executionSelector === broadcasterUpdate || record.params.operationType === broadcasterUpdateType))
        throw new BroadcasterHistoryError('Account broadcaster was rotated after mint');
    }
    records.push(...page);
    if (page.length < Number(pageSize)) return { from, records };
  }
}

function matchesReceipt(tx: Transaction, receipt: TransactionReceipt) {
  return receipt.transactionHash === tx.hash && receipt.blockHash === tx.blockHash && receipt.blockNumber === tx.blockNumber &&
    receipt.transactionIndex === tx.transactionIndex && isAddressEqual(receipt.from, tx.from) &&
    (tx.to === null ? receipt.to === null : receipt.to !== null && isAddressEqual(receipt.to, tx.to));
}

/** Full receipts indexed by canonical transaction order, including transactions unrelated to this Account. */
async function readBlockReceipts(ctx: SpendContext, blockHash: Hex, blockNumber: bigint) {
  const client = ctx.publicClient;
  const [block, count] = await Promise.all([
    client.getBlock({ blockHash, includeTransactions: true }),
    client.getBlockTransactionCount({ blockHash }),
  ]);
  if (block.hash !== blockHash || block.number !== blockNumber || block.transactions.length !== count)
    throw new Error(`incomplete transaction list for block ${blockHash}`);

  let receipts: TransactionReceipt[];
  try {
    receipts = await client.getBlockReceipts({ blockHash });
  } catch (e) {
    if (!(e instanceof BaseError) || !hasUnsupportedReceiptMethod(e)) throw e;
    receipts = [];
    for (const tx of block.transactions) receipts.push(await client.getTransactionReceipt({ hash: tx.hash }));
  }
  if (receipts.length !== count) throw new Error(`incomplete receipts for block ${blockHash}`);
  receipts.sort((a, b) => a.transactionIndex - b.transactionIndex);
  let logIndex = 0;
  for (const [index, tx] of block.transactions.entries()) {
    const receipt = receipts[index]!;
    if (tx.blockHash !== blockHash || tx.blockNumber !== blockNumber || tx.transactionIndex !== index ||
        !matchesReceipt(tx, receipt) || (receipt.status !== 'success' && receipt.status !== 'reverted'))
      throw new Error(`inconsistent receipt for ${tx.hash}`);
    for (const log of receipt.logs) {
      if (log.removed || log.blockHash !== blockHash || log.blockNumber !== blockNumber || log.transactionHash !== tx.hash ||
          log.transactionIndex !== index || log.logIndex !== logIndex++)
        throw new Error(`inconsistent receipt logs for ${tx.hash}`);
    }
  }
  return receipts;
}

function hasUnsupportedReceiptMethod(error: BaseError) {
  const cause = error.walk(err => err instanceof MethodNotFoundRpcError || err instanceof MethodNotSupportedRpcError);
  return cause instanceof MethodNotFoundRpcError || cause instanceof MethodNotSupportedRpcError;
}

/** Once the agent was assigned, setup may never restore or replace the holder. */
export async function previousAgent(ctx: SpendContext, account: Address, at: bigint) {
  const from = await mintBlock(ctx, account, at);
  const logs = await chunked(ctx, from, at, (a, b) => ctx.publicClient.getLogs({
    address: account, event: componentEvent, args: { functionSelector: SELECTOR.roleConfigExecute }, fromBlock: a, toBlock: b,
  }));
  for (const log of logs) {
    if (log.removed || !log.args.data) throw new Error('incomplete role history');
    const [action, role, , wallet] = decodeAbiParameters(roleFields, log.args.data);
    if (role === ROLE.agent && action === RoleConfigActionType.ADD_WALLET) return wallet;
  }
  return null;
}

/** Shares verified receipts among the role lookups of one collection. */
export function roleHistory(ctx: SpendContext, account: Address) {
  const blocks = new Map<Hex, TransactionReceipt[]>();
  return async (role: Hex, wallet: Address, receipt: TransactionReceipt) => {
    let receipts = blocks.get(receipt.blockHash);
    if (!receipts) {
      receipts = await readBlockReceipts(ctx, receipt.blockHash, receipt.blockNumber);
      blocks.set(receipt.blockHash, receipts);
    }
    const confirmed = receipts[receipt.transactionIndex];
    if (confirmed?.transactionHash !== receipt.transactionHash || confirmed.status !== receipt.status ||
        confirmed.logs.length !== receipt.logs.length || confirmed.logs.some((log, i) => {
          const other = receipt.logs[i]!;
          return log.logIndex !== other.logIndex || !isAddressEqual(log.address, other.address) ||
            log.data !== other.data || log.topics.join() !== other.topics.join();
        }))
      throw new Error(`receipts disagree for ${receipt.transactionHash}`);
    return hadRole(ctx, account, role, wallet, receipt, receipts);
  };
}

/** Start at the parent state and apply verified BasicAccount role mutations in transaction order. */
async function hadRole(ctx: SpendContext, account: Address, role: Hex, wallet: Address, receipt: TransactionReceipt, block: TransactionReceipt[]) {
  const client = ctx.publicClient;
  const readRole = (blockNumber: bigint) => client.readContract({
    address: account, abi: basicAccountAbi, functionName: 'hasRole', args: [role, wallet], blockNumber,
  });
  let held = await readRole(receipt.blockNumber - 1n);
  let beforeReceipt = held;
  for (const log of block.flatMap(r => r.logs)) {
    if (!isAddressEqual(log.address, account) || log.topics[0] !== componentTopic) continue;
    const { args: { functionSelector, data } } = decodeEventLog({ abi: [componentEvent], data: log.data, topics: log.topics });
    if (functionSelector === SELECTOR.roleConfigExecute) {
      const [action, changedRole, , changedWallet] = decodeAbiParameters(roleFields, data);
      if (changedRole !== role) continue;
      if (action === RoleConfigActionType.REMOVE_ROLE || action === RoleConfigActionType.CREATE_ROLE) held = false;
      if (isAddressEqual(wallet, changedWallet)) {
        if (action === RoleConfigActionType.ADD_WALLET) held = true;
        if (action === RoleConfigActionType.REVOKE_WALLET) held = false;
      }
    } else if (role === ROLE.broadcaster && functionSelector === broadcasterUpdate) {
      const [oldWallet, newWallet] = decodeAbiParameters([{ type: 'address' }, { type: 'address' }], data);
      if (isAddressEqual(wallet, oldWallet)) held = false;
      if (isAddressEqual(wallet, newWallet)) held = true;
    }
    if (log.transactionIndex! < receipt.transactionIndex) beforeReceipt = held;
  }
  if (held !== await readRole(receipt.blockNumber)) throw new Error('role history disagrees with end-of-block state');
  return beforeReceipt;
}

const versions = new WeakMap<SpendContext, Map<string, Promise<string>>>();
const protocolVersion = (ctx: SpendContext, account: Address) => {
  let entries = versions.get(ctx);
  if (!entries) versions.set(ctx, (entries = new Map()));
  const cache = entries;
  const key = account.toLowerCase();
  let v = cache.get(key);
  if (!v) {
    v = resolveProtocolVersion(ctx.publicClient, account).catch(error => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, v);
  }
  return v;
};

/** EIP-712 digest of a meta-transaction for its Account, as the Account verifies it. */
export async function metaDigest(ctx: SpendContext, account: Address, meta: MetaTransaction): Promise<Hex> {
  return hashTypedData(buildMetaTxTypedData(meta, account, ctx.chain.id, await protocolVersion(ctx, account)) as never);
}

/** The address that actually signed a meta-transaction (null when the signature does not recover). */
export async function metaSigner(ctx: SpendContext, account: Address, meta: MetaTransaction): Promise<{ digest: Hex; signer: Address | null }> {
  const digest = await metaDigest(ctx, account, meta);
  try {
    return { digest, signer: await recoverAddress({ hash: digest, signature: meta.signature }) };
  } catch {
    return { digest, signer: null };
  }
}

/** Decodes an Account requestAndApproveExecution call; null for anything else. */
export function decodeRequestAndApprove(input: Hex): MetaTransaction | null {
  try {
    const call = decodeFunctionData({ abi: basicAccountAbi, data: input });
    if (call.functionName !== 'requestAndApproveExecution') return null;
    return (call.args as unknown as [MetaTransaction])[0];
  } catch {
    return null;
  }
}

/**
 * Revert reason of a mined transaction from its trace (`debug_traceTransaction`, callTracer).
 * Null when the node has no trace API: an outer revert leaves no log, and a re-run of the call
 * on later state is an estimate, not evidence.
 */
export async function traceRevertReason(ctx: SpendContext, hash: Hex): Promise<string | null> {
  if (!ctx.trace) return null;
  try {
    const t = (await ctx.publicClient.request({
      method: 'debug_traceTransaction' as never,
      params: [hash, { tracer: 'callTracer' }] as never,
    })) as { output?: Hex };
    if (!t?.output || t.output === '0x') return null;
    return decodeErrorResult({ abi: [...spendGuardErrorAbi, ...ALL_ERROR_ABI], data: t.output }).errorName;
  } catch {
    return null;
  }
}

/** Another transaction took the broadcaster nonce of this snapshot; the caller retries on a new snapshot. */
export class NonceConflict extends Error {}

/**
 * Sends one broadcaster transaction with the broadcaster's CONFIRMED nonce at `snap`.
 *
 * The broadcaster key is dedicated to this module and only sends through here. A nonce is included
 * at most once, so requests that decide on the same snapshot — in this process or in another
 * instance — serialize: one is included, the others get `NonceConflict` (no next-nonce guessing).
 * Gas, fees and nonce derive only from the intent and the snapshot, so the same intent on the same
 * snapshot signs the same raw transaction and a retry finds its hash instead of sending another.
 */
export async function sendOnSnapshot(ctx: SpendContext, snap: RelaySnapshot, to: Address, data: Hex, gas: bigint): Promise<Hex> {
  const client = ctx.publicClient;
  const nonce = snap.broadcasterNonce;
  const [block, confirmedNonce] = await Promise.all([
    client.getBlock({ blockNumber: snap.number }),
    client.getTransactionCount({ address: ctx.broadcaster.address, blockTag: 'latest' }),
  ]);
  if (block.hash !== snap.hash || confirmedNonce !== nonce) {
    throw new NonceConflict(`snapshot of block ${snap.number} no longer matches the canonical chain and broadcaster nonce`);
  }
  const raw = await ctx.broadcaster.signTransaction({
    type: 'eip1559',
    chainId: ctx.chain.id,
    nonce,
    to,
    data,
    gas,
    value: 0n,
    maxPriorityFeePerGas: PRIORITY_FEE_WEI,
    maxFeePerGas: snap.baseFee * 2n + PRIORITY_FEE_WEI,
  });
  const hash = keccak256(raw);
  try {
    await client.request({ method: 'eth_sendRawTransaction', params: [raw] });
  } catch (e) {
    const known = await client.getTransaction({ hash }).then(
      () => true,
      () => false,
    );
    if (!known) throw new NonceConflict(`broadcaster nonce ${nonce} of block ${snap.number} is taken: ${(e as Error).message.split('\n')[0]}`);
  }
  return hash;
}
