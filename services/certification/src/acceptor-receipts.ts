import { setTimeout as delay } from 'node:timers/promises';
import type { Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  parseSignedReceipt, receiptId, signReceipt, slotOf, verifyReceiptSignature,
  type Receipt, type ReceiptKind, type SignedReceipt,
} from './receipts.js';

export type ReceiptInput = Pick<Receipt, 'certificateUid' | 'jobIdHash' | 'requestHash' | 'agentSigHash'> & {
  timestamp?: number;
};

export interface ReceiptResult {
  receiptId: Hex;
  status: 'accepted' | 'duplicate' | 'invalid';
  reason?: string;
}

export class ReceiptFlushError extends Error {
  constructor(readonly results: ReceiptResult[], cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'ReceiptFlushError';
  }
}

export interface ReceiptClientOptions {
  privateKey: Hex;
  chainId: number;
  licensrUrl: string;
  fetch?: typeof globalThis.fetch;
  batchSize?: number;
  maxAttempts?: number;
  backoffMs?: number;
  requestTimeoutMs?: number;
  now?: () => number;
  initial?: readonly SignedReceipt[];
}

function parseResults(text: string, batch: readonly SignedReceipt[]): ReceiptResult[] {
  let response: { results?: unknown } | null;
  try {
    response = JSON.parse(text);
  } catch (cause) {
    throw new Error('Invalid JSON response from POST /receipts', { cause });
  }
  if (!Array.isArray(response?.results)) throw new Error('Invalid response from POST /receipts');

  const batchIds = new Set(batch.map(({ receiptId }) => receiptId));
  return response.results.map((result: unknown) => {
    const { receiptId, status, reason } = (result ?? {}) as Partial<ReceiptResult>;
    if (!receiptId || !batchIds.has(receiptId)
      || (status !== 'accepted' && status !== 'duplicate' && status !== 'invalid')
      || (reason !== undefined && typeof reason !== 'string')) {
      throw new Error('Invalid receipt result from POST /receipts');
    }
    return reason === undefined ? { receiptId, status } : { receiptId, status, reason };
  });
}

export function createReceiptClient({
  privateKey, chainId, licensrUrl, fetch: send = globalThis.fetch,
  batchSize = 100, maxAttempts = 5, backoffMs = 500, requestTimeoutMs = 10_000,
  now = () => Math.floor(Date.now() / 1000), initial = [],
}: ReceiptClientOptions) {
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) throw new RangeError('batchSize must be 1–100');
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) throw new RangeError('maxAttempts must be a positive integer');
  if (!Number.isFinite(backoffMs) || backoffMs < 0) throw new RangeError('backoffMs must be nonnegative and finite');
  if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1 || requestTimeoutMs > 2_147_483_647) {
    throw new RangeError('requestTimeoutMs must be a positive integer within the Node timer range');
  }

  const account = privateKeyToAccount(privateKey);
  const acceptor = account.address.toLowerCase() as Hex;
  const url = `${licensrUrl.replace(/\/+$/, '')}/receipts`;
  const readReceipt = (value: SignedReceipt): SignedReceipt => {
    const parsed = parseSignedReceipt(value, chainId);
    if (typeof parsed === 'string') throw new Error(parsed);
    return parsed;
  };
  const queue = new Map<Hex, SignedReceipt>();
  for (const entry of initial) {
    const receipt = readReceipt(entry);
    if (!queue.has(receipt.receiptId)) queue.set(receipt.receiptId, receipt);
  }
  const signing = new Map<Hex, Promise<SignedReceipt>>();
  const outcomes = new Set([...queue.values()].filter(({ kind }) => kind !== 1).map(({ requestHash }) => requestHash));
  let activeFlush: Promise<ReceiptResult[]> | undefined;

  async function enqueue(kind: ReceiptKind, input: ReceiptInput): Promise<SignedReceipt> {
    const id = receiptId(chainId, acceptor, input.requestHash, slotOf(kind));
    const queued = queue.get(id);
    if (queued) return { ...queued };

    let pending = signing.get(id);
    if (!pending) {
      pending = signReceipt(account, chainId, { ...input, acceptor, kind, receiptId: id, timestamp: input.timestamp ?? now() })
        .then((signed) => {
          const receipt = readReceipt(signed);
          queue.set(id, receipt);
          return receipt;
        })
        .finally(() => signing.delete(id));
      signing.set(id, pending);
    }
    return { ...await pending };
  }

  async function sendBatch(batch: readonly SignedReceipt[]): Promise<ReceiptResult[]> {
    const body = JSON.stringify({ receipts: batch });
    for (let attempt = 1; ; attempt++) {
      let response: Response;
      let text: string | undefined;
      try {
        response = await send(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
          signal: AbortSignal.timeout(requestTimeoutMs),
        });
        if (response.ok) text = await response.text();
      } catch (error) {
        if (attempt === maxAttempts) throw error;
        await delay(backoffMs * 2 ** (attempt - 1));
        continue;
      }
      if (text !== undefined) return parseResults(text, batch);
      const { status } = response;
      const message = `POST /receipts returned HTTP ${status}`;
      if (status >= 400 && status < 500) {
        const details = await response.text().catch(() => '');
        throw new Error(details ? `${message}: ${details}` : message);
      }
      await response.body?.cancel().catch(() => {});
      if (status < 500 || status >= 600 || attempt === maxAttempts) throw new Error(message);
      await delay(backoffMs * 2 ** (attempt - 1));
    }
  }

  async function flushQueue(pending: SignedReceipt[]): Promise<ReceiptResult[]> {
    const results: ReceiptResult[] = [];
    for (let offset = 0; offset < pending.length; offset += batchSize) {
      const batch = pending.slice(offset, offset + batchSize);
      try {
        const received = await sendBatch(batch);
        for (const result of received) queue.delete(result.receiptId);
        results.push(...received);
      } catch (cause) {
        throw new ReceiptFlushError(results, cause);
      }
    }
    return results;
  }

  return {
    presented: (input: ReceiptInput) => enqueue(1, input),
    async outcome(outcome: 'completed' | 'failed', source: SignedReceipt, { timestamp }: { timestamp?: number } = {}): Promise<SignedReceipt> {
      const presented = readReceipt(source);
      if (presented.kind !== 1 || presented.acceptor !== acceptor) throw new Error('Expected a presented receipt from this acceptor');
      const { certificateUid, jobIdHash, requestHash, agentSigHash } = presented;
      if (outcomes.has(requestHash)) throw new Error(`Outcome already recorded for requestHash ${requestHash}`);
      outcomes.add(requestHash);
      try {
        if (!await verifyReceiptSignature(chainId, presented)) throw new Error('Invalid signature on the presented receipt');
        return await enqueue(outcome === 'completed' ? 2 : 3, { certificateUid, jobIdHash, requestHash, agentSigHash, timestamp });
      } catch (error) {
        outcomes.delete(requestHash);
        throw error;
      }
    },
    /** Send the queue snapshot taken at the start of the flush. Concurrent calls share its
     * result. Receipts added during the flush remain queued for the next call. */
    flush(): Promise<ReceiptResult[]> {
      if (!activeFlush) {
        const pending = [...queue.values()];
        activeFlush = Promise.resolve().then(() => flushQueue(pending)).finally(() => { activeFlush = undefined; });
      }
      return activeFlush;
    },
    pending: () => Array.from(queue.values(), (receipt) => ({ ...receipt })),
  };
}
