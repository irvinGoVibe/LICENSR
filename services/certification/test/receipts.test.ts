import { gunzipSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { keccak256, type Hex } from 'viem';
import {
  createReceiptClient, ReceiptFlushError, type ReceiptClientOptions, type ReceiptInput, type ReceiptResult,
} from '../src/acceptor-receipts.js';
import {
  buildEpoch, buildMerkle, decodeEpochFile, encodeEpochFile, epochDataHash, epochFileName, epochId,
  parseSignedReceipt, receiptId, receiptLeaf, signReceipt, verifyMerkleProof, verifyReceiptSignature,
  type Receipt, type SignedReceipt,
} from '../src/receipts.js';

const hex32 = (value: number): Hex => `0x${value.toString(16).padStart(64, '0')}`;
const testPrivateKey = hex32(1);
const chainId = 8453;
const epochStart = 1_796_562_000;
const licensrUrl = 'https://licensr.example/';

const input: ReceiptInput = { certificateUid: hex32(2), jobIdHash: hex32(11), requestHash: hex32(21), agentSigHash: hex32(31) };
const secondInput: ReceiptInput = { certificateUid: hex32(1), jobIdHash: hex32(12), requestHash: hex32(22), agentSigHash: hex32(32) };

function client(options: Partial<ReceiptClientOptions> = {}) {
  const unexpectedNetwork = vi.fn<typeof fetch>().mockRejectedValue(new Error('Unexpected request'));
  return createReceiptClient({ privateKey: testPrivateKey, chainId, licensrUrl, backoffMs: 0, now: () => epochStart, fetch: unexpectedNetwork, ...options });
}

function requestReceipts(options?: RequestInit): SignedReceipt[] {
  expect(options).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
  return JSON.parse(options?.body as string).receipts;
}

function resultsFor(receipts: SignedReceipt[], status: ReceiptResult['status']): ReceiptResult[] {
  return receipts.map(({ receiptId }) => ({ receiptId, status }));
}

let vectors: SignedReceipt[];
beforeAll(async () => {
  const sdk = client();
  const presented = await sdk.presented(input);
  vectors = [
    presented,
    await sdk.outcome('completed', presented, { timestamp: epochStart + 1 }),
    await sdk.presented({ ...secondInput, timestamp: epochStart + 2 }),
  ];
});

describe('signed receipts', () => {
  it('signs presented and completed with the same request and different IDs (ac-receipt-signed)', async () => {
    const [presented, completed] = vectors;
    expect(presented).toMatchObject({ kind: 1, timestamp: epochStart, acceptor: '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf' });
    expect(completed).toMatchObject({ kind: 2, jobIdHash: presented.jobIdHash, requestHash: presented.requestHash, acceptor: presented.acceptor });
    expect(completed.receiptId).not.toBe(presented.receiptId);
    expect(await verifyReceiptSignature(chainId, presented)).toBe(true);
    expect(await verifyReceiptSignature(chainId, completed)).toBe(true);
    expect(await verifyReceiptSignature(84532, presented)).toBe(false);
    expect(await verifyReceiptSignature(chainId, await signReceipt(hex32(2), chainId, presented))).toBe(false);
    expect(await verifyReceiptSignature(chainId, { ...presented, timestamp: presented.timestamp + 1 })).toBe(false);
  });

  it('matches the independently generated EIP-712, leaf, root and gzip vectors for DOC-0015', () => {
    expect(vectors.map((r) => ({ receiptId: r.receiptId, leaf: receiptLeaf(r) }))).toEqual([
      {
        receiptId: '0x09e8136014da9d0fd9bfbbb167feac2245a323c4093a5f6306ceb7289213695d',
        leaf: '0xc758ce2ee3608308fab4127a0f3c62027972ea8d37a2e2d4c5635d86520b2e8f',
      },
      {
        receiptId: '0x7ace4e8080a2cdb392e3b78031f6d716fa18741c5723c743b9e4e239f3ab3ba4',
        leaf: '0x0c3dcb4af2b426fa5b13c48f74144d1290431a8d3754c08b6b828b3802848bc6',
      },
      {
        receiptId: '0x5ce51fbe496f05f76c48826db148f106454d237487d2328a1da2020a62225f6d',
        leaf: '0xdd0bfd23f613d05bf95cdfba33571c0d60f4b15815c0599b52a82f4e16eece36',
      },
    ]);
    expect(vectors[0].acceptorSig).toBe('0xa45b8399fd2a5c6ffbd28139a3b76198350fc10e955fa12a3ea96f71601b37f329b7c66809f6846f4d41d2cf9c8038e860062dd9008cf8d11fe21a52d56566621c');
    expect(buildEpoch(vectors)).toMatchObject({
      count: 3,
      root: '0x4610b57a90e7bef190979928f20b2bafc103204c89dd434c6fdc4c675ad32fac',
      dataHash: '0xa9877cc828a2b78d18415c163bbb4c1a3290c06699c18952dec326ed26c5f502',
    });
  });

  it('rejects malleated high-s signatures, non-Ethereum v values and compact signatures', async () => {
    const [receipt] = vectors;
    const { acceptorSig } = receipt;
    const order = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
    const highS = (order - BigInt(`0x${acceptorSig.slice(66, 130)}`)).toString(16).padStart(64, '0');
    const flippedV = acceptorSig.endsWith('1b') ? '1c' : '1b';
    const mutations: Hex[] = [
      `${acceptorSig.slice(0, 66)}${highS}${flippedV}` as Hex,
      `${acceptorSig.slice(0, -2)}00` as Hex,
      `${acceptorSig.slice(0, -2)}01` as Hex,
      `${acceptorSig.slice(0, -2)}ff` as Hex,
      acceptorSig.slice(0, -2) as Hex,
    ];
    for (const signature of mutations) {
      const mutated = { ...receipt, acceptorSig: signature };
      expect(parseSignedReceipt(mutated, chainId)).toMatch(/acceptorSig/);
      expect(await verifyReceiptSignature(chainId, mutated)).toBe(false);
    }
  });

  it('strictly parses the JSON form and validates the ID in the supplied chain', () => {
    const [signed, completed] = vectors;
    expect(parseSignedReceipt(signed, chainId)).toEqual(signed);
    expect(parseSignedReceipt({ ...signed, extra: true }, chainId)).toMatch(/fields/);
    expect(parseSignedReceipt({ ...signed, kind: 0 }, chainId)).toMatch(/kind/);
    expect(parseSignedReceipt({ ...signed, receiptId: hex32(0) }, chainId)).toMatch(/receiptId/);
    expect(parseSignedReceipt({ ...signed, receiptId: completed.receiptId }, chainId)).toMatch(/receiptId/);
    expect(parseSignedReceipt(signed, 84532)).toMatch(/receiptId/);
    expect(parseSignedReceipt({ ...signed, acceptor: signed.acceptor.toUpperCase() }, chainId)).toMatch(/acceptor/);
    expect(parseSignedReceipt({ ...signed, agentSigHash: `${signed.agentSigHash.slice(0, -1)}\n` }, chainId)).toMatch(/agentSigHash/);
    expect(parseSignedReceipt({ ...signed, acceptorSig: '0x00' }, chainId)).toMatch(/acceptorSig/);
    for (const timestamp of [-1, 0.5, 2 ** 53 + 2, '0']) {
      expect(parseSignedReceipt({ ...signed, timestamp }, chainId)).toMatch(/timestamp/);
    }
    for (const timestamp of [0, 2 ** 53]) {
      expect(parseSignedReceipt({ ...signed, timestamp }, chainId)).toEqual({ ...signed, timestamp });
    }
  });
});

describe('receipt epochs', () => {
  it.each([1, 2, 3, 5, 8])('verifies every proof with %i leaves', (count) => {
    const leaves = Array.from({ length: count }, (_, i) => receiptLeaf({ ...vectors[0], receiptId: hex32(i) }));
    const tree = buildMerkle(leaves);
    for (const [i, leaf] of leaves.entries()) expect(verifyMerkleProof(leaf, tree.proof(i), tree.root)).toBe(true);
    if (count === 1) {
      expect(tree.root).toBe(leaves[0]);
      expect(tree.proof(0)).toEqual([]);
    }
    if (count === 3) expect(tree.proof(2)).toHaveLength(1);
  });

  it('matches the independent five-receipt root and final-leaf proof vectors', async () => {
    const sdk = client();
    const fourth = await sdk.presented({
      certificateUid: hex32(1), jobIdHash: hex32(13), requestHash: hex32(23), agentSigHash: hex32(33), timestamp: epochStart + 3,
    });
    const fifth = await sdk.presented({
      certificateUid: hex32(3), jobIdHash: hex32(14), requestHash: hex32(24), agentSigHash: hex32(34), timestamp: epochStart + 4,
    });
    expect([fourth, fifth].map((r) => ({ receiptId: r.receiptId, leaf: receiptLeaf(r) }))).toEqual([
      {
        receiptId: '0xd35af2911b4eaf4b6246593a20e57928960a4044363d1575c6f47df9e8dd688a',
        leaf: '0x75c0dff1941ac584fca86feb33af2bda87e8ebdc21cccf18ff5dae31d6d10afe',
      },
      {
        receiptId: '0x2808d926ec3c49e4e21030442e9787da8c6db093b91346d671ddb4bb3890d7f0',
        leaf: '0xa741eb6ddb2559fc7dfae57ba026e84614f2a3227b97532aa2de45ff75b70a44',
      },
    ]);
    const { ordered, root, proofs } = buildEpoch([fifth, ...vectors, fourth]);
    expect(ordered.at(-1)).toEqual(fifth);
    expect(root).toBe('0x0369e1526eb3e33bcf99c8ef5fa5571202d5709b10c527f440aab55c12f0fb7b');
    expect(proofs.get(fifth.receiptId)).toEqual(['0x6cc34ce2a1392baebc4dac5c2f1e7f110c50aade7dec5fa635369a74d6dbc7c0']);
  });

  it('sorts by certificate UID then receipt ID and builds proofs that bind every receipt field', () => {
    const epoch = buildEpoch(vectors);
    expect(epoch.ordered).toEqual([vectors[2], vectors[0], vectors[1]]);
    expect(buildEpoch([...vectors].reverse())).toEqual(epoch);
    const receipt = vectors[0];
    const proof = epoch.proofs.get(receipt.receiptId)!;
    expect(verifyMerkleProof(receiptLeaf(receipt), proof, epoch.root)).toBe(true);
    const changes: Partial<Receipt>[] = [
      { certificateUid: hex32(0) }, { acceptor: '0x0000000000000000000000000000000000000000' }, { kind: 3 },
      { jobIdHash: hex32(0) }, { requestHash: hex32(0) }, { agentSigHash: hex32(0) }, { receiptId: hex32(0) },
      { timestamp: receipt.timestamp + 1 },
    ];
    for (const change of changes) {
      expect(verifyMerkleProof(receiptLeaf({ ...receipt, ...change }), proof, epoch.root)).toBe(false);
    }
  });

  it('writes canonical JSONL and gzip bytes and decodes them with optional chain validation', () => {
    const { ordered, file, dataHash } = buildEpoch(vectors);
    const id = epochId(epochStart + 60);
    expect(id).toBe('2026-12-06T13');
    expect(epochFileName(id)).toBe('epoch-2026-12-06T13.jsonl.gz');
    expect(file).toEqual(encodeEpochFile(ordered));
    expect(file[9]).toBe(0xff);
    expect(epochDataHash(file)).toBe(dataHash);
    expect(decodeEpochFile(file)).toEqual(ordered);
    expect(decodeEpochFile(file, chainId)).toEqual(ordered);
    expect(() => decodeEpochFile(file, 84532)).toThrow(/epoch line 1.*receiptId/);
    const jsonl = gunzipSync(file);
    expect(keccak256(jsonl)).toBe('0x28786f89e2e7521406528ce5db2deffe541a63f3d8bc1ee10a9986b3c4ed005f');
    expect(jsonl.toString('utf8')).toBe(ordered.map((r) => JSON.stringify(r)).join('\n') + '\n');
    const { acceptorSig, ...receipt } = ordered[0];
    expect(encodeEpochFile([{ acceptorSig, ...receipt }])).toEqual(encodeEpochFile([ordered[0]]));
  });

  it('guards proof indexes and declines empty or ambiguous epochs', () => {
    expect(() => buildMerkle([receiptLeaf(vectors[0])]).proof(1)).toThrow(RangeError);
    expect(() => buildEpoch([])).toThrow(/without leaves/);
    expect(() => buildEpoch([vectors[0], vectors[0]])).toThrow(/Duplicate receiptId/);
  });
});

describe('receipt client', () => {
  it('retries the identical batch of 100 after a lost response and consumes duplicate results', async () => {
    const source = client();
    const pending = await Promise.all(Array.from({ length: 100 }, (_, n) => source.presented({ ...input, requestHash: hex32(n) })));
    const send = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('Connection reset after acceptance'))
      .mockResolvedValueOnce(Response.json({ results: resultsFor(pending, 'duplicate') }));
    const sdk = client({ fetch: send, initial: pending });

    expect(await sdk.flush()).toEqual(resultsFor(pending, 'duplicate'));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toBe('https://licensr.example/receipts');
    expect(send.mock.calls[1][1]).toMatchObject({ body: send.mock.calls[0][1]?.body });
    expect(requestReceipts(send.mock.calls[0][1])).toEqual(pending);
    expect(sdk.pending()).toEqual([]);
  });

  it('sends 250 queued receipts in batches of 100, 100 and 50', async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async (_, options) => {
      return Response.json({ results: resultsFor(requestReceipts(options), 'accepted') });
    });
    const sdk = client({ fetch: send });
    const receipts = await Promise.all(Array.from({ length: 250 }, (_, n) => sdk.presented({ ...input, requestHash: hex32(n) })));
    const results = await sdk.flush();
    expect(send.mock.calls.map(([, options]) => requestReceipts(options).length)).toEqual([100, 100, 50]);
    expect(results).toEqual(resultsFor(receipts, 'accepted'));
    expect(sdk.pending()).toEqual([]);
  });

  it('retries 5xx up to maxAttempts and keeps the batch pending after failure', async () => {
    const responses: Response[] = [];
    const send = vi.fn<typeof fetch>().mockImplementation(async () => {
      const response = new Response('Temporarily unavailable', { status: 503 });
      responses.push(response);
      return response;
    });
    const sdk = client({ fetch: send, initial: vectors, maxAttempts: 3 });
    await expect(sdk.flush()).rejects.toThrow('HTTP 503');
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls.map(([, options]) => options?.body)).toEqual(Array.from({ length: 3 }, () => send.mock.calls[0][1]?.body));
    expect(responses.every((response) => response.bodyUsed)).toBe(true);
    expect(sdk.pending()).toEqual(vectors);
  });

  it('returns earlier results on a later 4xx with the error body and does not retry', async () => {
    const invalid = { ...resultsFor([vectors[0]], 'invalid')[0], reason: 'Rejected by Licensr' };
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ results: [invalid] }))
      .mockResolvedValueOnce(new Response('Rate limit exceeded', { status: 429 }));
    const sdk = client({ fetch: send, initial: vectors, batchSize: 1 });
    await expect(sdk.flush()).rejects.toMatchObject({
      name: 'ReceiptFlushError', message: 'POST /receipts returned HTTP 429: Rate limit exceeded', results: [invalid],
    });
    expect(send).toHaveBeenCalledTimes(2);
    expect(sdk.pending()).toEqual(vectors.slice(1));
  });

  it('retries network failures until maxAttempts and exposes the original failure', async () => {
    const cause = new Error('Network unavailable');
    const send = vi.fn<typeof fetch>().mockRejectedValue(cause);
    const sdk = client({ fetch: send, initial: vectors, maxAttempts: 2 });
    const failure = sdk.flush();
    await expect(failure).rejects.toBeInstanceOf(ReceiptFlushError);
    await expect(failure).rejects.toMatchObject({ cause, results: [] });
    expect(send).toHaveBeenCalledTimes(2);
    expect(sdk.pending()).toEqual(vectors);
  });

  it('times out each hanging request and retries with a fresh abort signal', async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async (_, options) => {
      await delay(250, undefined, { signal: options?.signal ?? undefined });
      return Response.json({ results: [] });
    });
    const sdk = client({ fetch: send, initial: vectors, maxAttempts: 2, requestTimeoutMs: 5 });
    await expect(sdk.flush()).rejects.toMatchObject({ results: [], cause: { cause: { name: 'TimeoutError' } } });
    expect(send).toHaveBeenCalledTimes(2);
    const [first, second] = send.mock.calls.map(([, options]) => options?.signal);
    expect(first?.aborted && second?.aborted).toBe(true);
    expect(first).not.toBe(second);
    expect(sdk.pending()).toEqual(vectors);
  });

  it.each([
    ['foreign receiptId', () => Response.json({ results: [{ receiptId: hex32(0), status: 'accepted' }] }), /Invalid receipt result/],
    ['unexpected status', () => Response.json({ results: [{ receiptId: vectors[0].receiptId, status: 'queued' }] }), /Invalid receipt result/],
    ['non-JSON success', () => new Response('Not JSON'), /Invalid JSON response/],
  ] as const)('keeps the queue when a response has %s', async (_, response, message) => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(response());
    const sdk = client({ fetch: send, initial: vectors });
    await expect(sdk.flush()).rejects.toThrow(message);
    expect(send).toHaveBeenCalledTimes(1);
    expect(sdk.pending()).toEqual(vectors);
  });

  it('removes only acknowledged receipts and shares an in-progress flush', async () => {
    const invalid = { ...resultsFor([vectors[0]], 'invalid')[0], reason: 'Rejected by Licensr' };
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ results: [invalid] }));
    const sdk = client({ fetch: send, initial: vectors });
    const [first, second] = await Promise.all([sdk.flush(), sdk.flush()]);
    expect(first).toEqual([invalid]);
    expect(second).toEqual(first);
    expect(send).toHaveBeenCalledTimes(1);
    expect(sdk.pending()).toEqual(vectors.slice(1));
  });

  it('leaves receipts added during an active flush in the next snapshot', async () => {
    let reply!: (response: Response) => void;
    const firstResponse = new Promise<Response>((resolve) => { reply = resolve; });
    const send = vi.fn<typeof fetch>().mockReturnValueOnce(firstResponse).mockImplementation(async (_, options) => {
      return Response.json({ results: resultsFor(requestReceipts(options), 'accepted') });
    });
    const sdk = client({ fetch: send, initial: [vectors[0]] });
    const flush = sdk.flush();
    const added = await sdk.presented(secondInput);
    expect(sdk.flush()).toBe(flush);
    expect(requestReceipts(send.mock.calls[0][1])).toEqual([vectors[0]]);
    const firstResults = resultsFor([vectors[0]], 'accepted');
    reply(Response.json({ results: firstResults }));
    expect(await flush).toEqual(firstResults);
    expect(sdk.pending()).toEqual([added]);
    expect(await sdk.flush()).toEqual(resultsFor([added], 'accepted'));
    expect(sdk.pending()).toEqual([]);
  });

  it('deduplicates concurrent signing and restored receipts by ID', async () => {
    const sdk = client();
    const [first, concurrent] = await Promise.all([
      sdk.presented(input),
      sdk.presented({ ...input, timestamp: epochStart + 1 }),
    ]);
    expect(concurrent).toEqual(first);
    expect(sdk.pending()).toEqual([first]);

    const later = await client().presented({ ...input, timestamp: epochStart + 2 });
    const restored = client({ initial: [first, later] });
    expect(await restored.presented({ ...input, timestamp: epochStart + 3 })).toEqual(first);
    expect(restored.pending()).toEqual([first]);
  });

  it('binds the outcome to a valid presented receipt signed by this acceptor', async () => {
    const [presented, completed] = vectors;
    const sdk = client();
    const foreign = await client({ privateKey: hex32(2) }).presented(input);
    await expect(sdk.outcome('failed', foreign)).rejects.toThrow(/from this acceptor/);
    await expect(sdk.outcome('failed', completed)).rejects.toThrow(/Expected a presented receipt/);
    await expect(sdk.outcome('failed', { ...presented, jobIdHash: hex32(0) })).rejects.toThrow(/Invalid signature/);
    expect(sdk.pending()).toEqual([]);
    expect(await sdk.outcome('failed', presented, { timestamp: epochStart + 42 })).toMatchObject({
      ...input, timestamp: epochStart + 42, kind: 3,
    });
  });

  it('reserves the outcome slot across parallel signing, flushing and a restored queue', async () => {
    const sdk = client({ fetch: vi.fn<typeof fetch>().mockImplementation(async (_, options) => {
      return Response.json({ results: resultsFor(requestReceipts(options), 'accepted') });
    }) });
    const [presented] = vectors;
    const pending = sdk.outcome('failed', presented);
    await expect(sdk.outcome('completed', presented)).rejects.toThrow(/Outcome already recorded/);
    const failed = await pending;
    expect(failed.kind).toBe(3);
    expect(failed.receiptId).toBe(receiptId(chainId, failed.acceptor, failed.requestHash, 'outcome'));
    expect(failed.receiptId).toBe(vectors[1].receiptId);
    await sdk.flush();
    await expect(sdk.outcome('failed', presented)).rejects.toThrow(/Outcome already recorded/);
    await expect(client({ initial: [failed] }).outcome('completed', presented)).rejects.toThrow(/Outcome already recorded/);
  });
});
