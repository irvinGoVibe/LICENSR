import { gunzipSync, gzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keccak256, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { createReceiptClient, type ReceiptInput } from '../src/acceptor-receipts.js';
import { createApp } from '../src/api.js';
import type { AppConfig } from '../src/config.js';
import { ChainError } from '../src/eas.js';
import { createReceiptService, ReceiptStoreUnavailable } from '../src/receipt-service.js';
import type { PublishEpochFile } from '../src/receipt-store.js';
import {
  decodeEpochFile, encodeEpochFile, epochId, orderReceipts, receiptId, receiptLeaf, signReceipt, verifyMerkleProof,
  type ReceiptKind, type SignedReceipt,
} from '../src/receipts.js';
import { decodeCertificateStats, decodeIssuerStats, decodeReceiptBatch, encodeAccreditation, encodeMaster } from '../src/schemas.js';
import { FakeChain, ZERO_BYTES32 } from './fake-chain.js';
import { fakeStores } from './fake-store.js';

const hex = (value: number): Hex => `0x${value.toString(16).padStart(64, '0')}`;
const key = hex(1);
const secondKey = hex(2);
const strangerKey = hex(3);
const signer = (privateKey: Hex) => privateKeyToAccount(privateKey).address.toLowerCase() as Hex;
const acceptor = signer(key);
const secondAcceptor = signer(secondKey);
const issuer = signer(hex(4));
const licensr = signer(hex(5));
const chainId = 8453;
const startTime = 1_796_562_000;
const hour = 3600;
const cronToken = 'test-cron-token';
const origin = 'https://licensr.example';
const publicOrigin = 'https://epoch-files.example';
const storePrefix = `receipts/${chainId}/`;
const schemaUids = {
  accreditation: hex(90), master: hex(91), agent: hex(92),
  receiptBatch: hex(93), certificateStats: hex(94), issuerStats: hex(95),
};
const config: AppConfig = {
  adminToken: 'test-admin-token', licensrAddress: licensr, schemaUids,
  receiptAcceptors: [acceptor, secondAcceptor],
};

let chain: FakeChain;
let stores: ReturnType<typeof fakeStores>;
let files: Map<string, Uint8Array>;
let publishFile: PublishEpochFile;
let service: ReturnType<typeof createReceiptService>;
let app: ReturnType<typeof createApp>;

function restart(settings = config) {
  service = createReceiptService({
    config: settings, chain, stores: { private: stores.private, publishEpochFile: (path, bytes) => publishFile(path, bytes) },
    now: () => chain.now,
    issuerIndexer: async (address) => [...chain.store.values()]
      .filter(({ schema, attester }) => schema === schemaUids.agent && attester === address)
      .map(({ uid }) => ({ uid, issuedAt: Number(chain.now) })),
  });
  app = createApp({ config: settings, chain, receipts: service, manifestStores: stores, cronSecret: cronToken });
}

beforeEach(() => {
  chain = new FakeChain(licensr);
  chain.now = BigInt(startTime);
  stores = fakeStores();
  files = new Map();
  publishFile = async (path, bytes) => {
    const dataUri = `${publicOrigin}/${path}`;
    const stored = files.get(dataUri) ?? Uint8Array.from(bytes);
    files.set(dataUri, stored);
    return { dataUri, bytes: stored };
  };
  restart();
});

const input = (job: number, certificateUid: Hex = hex(60)): ReceiptInput =>
  ({ certificateUid, jobIdHash: hex(job + 1000), requestHash: hex(job), agentSigHash: hex(job + 2000) });

function client(privateKey = key, initial?: SignedReceipt[]) {
  const send: typeof fetch = async (request, init) => app.request(request, init);
  return createReceiptClient({
    privateKey, chainId, initial, licensrUrl: origin, fetch: send, maxAttempts: 1, now: () => Number(chain.now),
  });
}

function post(receipts: unknown[]) {
  return app.request('/receipts', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ receipts }),
  });
}

const cron = (kind: 'epoch' | 'stats') =>
  app.request(`/internal/receipts/${kind}`, { headers: { authorization: `Bearer ${cronToken}` } });

async function publish(kind: 'epoch' | 'stats') {
  const response = await cron(kind);
  expect(response.status).toBe(200);
  return response.json();
}

const bySchema = (schema: string) => [...chain.store.values()].filter((attestation) => attestation.schema === schema);

function issueAccreditation(): Hex {
  return chain.put({
    schema: schemaUids.accreditation, recipient: issuer, expirationTime: 0n, refUID: ZERO_BYTES32,
    data: encodeAccreditation({ methodologyId: 'verdict', scope: 'verdict' }),
  }, licensr).uid as Hex;
}

function issueMaster(accreditationUid: string = ZERO_BYTES32): Hex {
  return chain.put({
    schema: schemaUids.master, recipient: issuer, expirationTime: 0n, refUID: accreditationUid,
    data: encodeMaster({ assessmentId: 'verdict', assessmentVersion: '1', assessmentHash: hex(50), scope: 'verdict', criteria: '[]' }),
  }, issuer).uid as Hex;
}

function issueAgent(masterUid: Hex): Hex {
  return chain.put({
    schema: schemaUids.agent, recipient: issuer, expirationTime: 0n, refUID: masterUid, data: '0x',
  }, issuer).uid as Hex;
}

async function signed(job: number, kind: ReceiptKind, options: Partial<SignedReceipt> = {}, privateKey = key) {
  const fields = input(job);
  const address = options.acceptor ?? signer(privateKey);
  return signReceipt(privateKey, chainId, {
    ...fields, acceptor: address, kind, timestamp: Number(chain.now),
    receiptId: receiptId(chainId, address, fields.requestHash, kind === 1 ? 'presented' : 'outcome'),
    ...options,
  });
}

describe('receipt intake', () => {
  it('checks one accreditation per acceptor across new agents and masters and caches chain reads only within the batch', async () => {
    const accreditation = issueAccreditation();
    const master = issueMaster(accreditation);
    const laterMaster = issueMaster(accreditation);
    const first = issueAgent(master);
    const second = issueAgent(laterMaster);
    const outside = issueAgent(issueMaster(issueAccreditation()));
    restart({
      ...config,
      receiptInternalAccreditations: [`${acceptor}:${accreditation}`],
      receiptInternalBindings: [`${acceptor}:${outside}`],
    });

    const internal = { agentSigHash: hex(0) };
    const receipt = await signed(1, 2, { ...internal, certificateUid: first });
    const read = vi.spyOn(chain, 'getAttestation');
    const response = await post([
      receipt,
      await signed(2, 3, { ...internal, certificateUid: first }),
      await signed(3, 2, { ...internal, certificateUid: second }),
      await signed(4, 2, { ...internal, certificateUid: outside }),
      await signed(5, 2, { ...internal, certificateUid: first }, secondKey),
      await signed(6, 1, { ...internal, certificateUid: first }),
      await signed(7, 1, { certificateUid: first }),
      await signed(7, 2, { certificateUid: first }),
    ]);
    expect(response.status).toBe(200);
    const { results } = await response.json();
    expect(results.map(({ status, reason }: { status: string; reason?: string }) => reason ?? status)).toEqual([
      'accepted', 'accepted', 'accepted', 'outcome_without_presented', 'outcome_without_presented',
      'malformed', 'accepted', 'accepted',
    ]);
    for (const uid of [first, second, master, laterMaster, accreditation]) {
      expect(read.mock.calls.filter(([key]) => key === uid)).toHaveLength(1);
    }

    await chain.revoke(schemaUids.accreditation, accreditation);
    expect(await (await post([receipt, await signed(8, 2, { ...internal, certificateUid: first })])).json())
      .toMatchObject({ results: [{ status: 'duplicate' }, { status: 'invalid', reason: 'outcome_without_presented' }] });
  });

  it('isolates an RPC failure to the affected certificates and rechecks them on retry', async () => {
    const accreditation = issueAccreditation();
    const master = issueMaster(accreditation);
    const unavailable = issueAgent(master);
    const available = issueAgent(master);
    restart({ ...config, receiptInternalAccreditations: [`${acceptor}:${accreditation}`] });
    const lookup = chain.getAttestation.bind(chain);
    const read = vi.spyOn(chain, 'getAttestation').mockImplementation(async (uid) => {
      if (uid === unavailable) throw new ChainError('EAS temporarily unavailable');
      return lookup(uid);
    });
    const internal = { agentSigHash: hex(0) };
    const delayed = await signed(1, 2, { ...internal, certificateUid: unavailable });
    const ready = await signed(2, 2, { ...internal, certificateUid: available });
    expect(await (await post([delayed, ready])).json()).toEqual({ results: [
      { receiptId: delayed.receiptId, status: 'invalid', reason: 'certificate_unavailable' },
      { receiptId: ready.receiptId, status: 'accepted' },
    ] });
    read.mockRestore();
    expect(await (await post([delayed, ready])).json()).toEqual({ results: [
      { receiptId: delayed.receiptId, status: 'accepted' },
      { receiptId: ready.receiptId, status: 'duplicate' },
    ] });
  });

  it('bounds a stalled EAS read without discarding a healthy receipt in the batch', async () => {
    const accreditation = issueAccreditation();
    const master = issueMaster(accreditation);
    const blocked = await signed(1, 2, { certificateUid: issueAgent(master), agentSigHash: hex(0) });
    const ready = await signed(2, 2, { certificateUid: issueAgent(master), agentSigHash: hex(0) });
    restart({ ...config, receiptInternalAccreditations: [`${acceptor}:${accreditation}`] });
    const budget = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(budget.signal);
    const lookup = chain.getAttestation.bind(chain);
    vi.spyOn(chain, 'getAttestation').mockImplementation((uid) =>
      uid === blocked.certificateUid ? new Promise(() => {}) : lookup(uid));
    const create = stores.private.create.bind(stores.private);
    vi.spyOn(stores.private, 'create').mockImplementation(async (path, value) => {
      const saved = await create(path, value);
      if (path.endsWith(`/by-id/${ready.receiptId}.json`)) budget.abort();
      return saved;
    });
    try {
      expect(await (await post([blocked, ready])).json()).toEqual({ results: [
        { receiptId: blocked.receiptId, status: 'invalid', reason: 'certificate_unavailable' },
        { receiptId: ready.receiptId, status: 'accepted' },
      ] });
    } finally {
      timeout.mockRestore();
    }
  });

  it('publishes internal outcomes only for the configured acceptor and certificate pair', async () => {
    const masterUid = issueMaster();
    const certificateUid = issueAgent(masterUid);
    const otherCertificate = issueAgent(masterUid);
    const settings = { ...config, receiptInternalBindings: [`${acceptor}:${certificateUid}`] };
    restart(settings);

    const internal = { certificateUid, agentSigHash: hex(0) };
    const completed = await signed(1, 2, internal);
    const failed = await signed(2, 3, internal);
    const otherAcceptor = await signed(3, 2, internal, secondKey);
    const missingPresented = await signed(4, 2, { certificateUid });
    const unbound = await signed(5, 2, { ...internal, certificateUid: otherCertificate });
    const presented = await signed(6, 1, internal);
    const conflicting = await signed(1, 3, internal);
    const response = await post([completed, completed, failed, otherAcceptor, missingPresented, unbound, presented, conflicting]);
    const { results } = await response.json();
    expect(response.status).toBe(200);
    expect(results.map(({ status, reason }: { status: string; reason?: string }) => reason ?? status)).toEqual([
      'accepted', 'duplicate', 'accepted', 'outcome_without_presented', 'outcome_without_presented',
      'outcome_without_presented', 'malformed', 'conflicting_outcome',
    ]);

    expect(await publish('epoch')).toMatchObject({ published: true, count: 2 });
    expect(await publish('stats')).toMatchObject({ published: true });
    expect(await service.certificateWorkStats(certificateUid)).toMatchObject({ presented: 0, completed: 1, failed: 1 });

    chain.now += BigInt(25 * hour);
    restart(settings);
    expect(await (await post([completed])).json()).toEqual({ results: [{ receiptId: completed.receiptId, status: 'duplicate' }] });
    expect(await publish('epoch')).toMatchObject({ published: false });
    expect(await service.certificateWorkStats(certificateUid)).toMatchObject({ presented: 0, completed: 1, failed: 1 });
  });

  it('deduplicates a 100-item SDK batch and publishes each ID once (ac-idempotent-retry)', async () => {
    const agent = issueAgent(issueMaster());
    let firstReply: unknown;
    const sdk = createReceiptClient({
      privateKey: key, chainId, licensrUrl: origin, backoffMs: 0, maxAttempts: 2, now: () => Number(chain.now),
      fetch: async (request, init) => {
        const reply = await app.request(request, init);
        if (firstReply === undefined) {
          firstReply = await reply.json();
          throw new Error('Lost response after Licensr saved the batch');
        }
        return reply;
      },
    });
    for (let job = 1; job <= 50; job++) {
      const presented = await sdk.presented(input(job, agent));
      await sdk.outcome('completed', presented);
    }
    const batch = sdk.pending();
    const expected = (status: string) => batch.map(({ receiptId }) => ({ receiptId, status }));
    expect(await sdk.flush()).toEqual(expected('duplicate'));
    expect(firstReply).toEqual({ results: expected('accepted') });
    expect(sdk.pending()).toEqual([]);

    expect(await publish('epoch')).toMatchObject({ published: true, count: 100 });
    const [file] = files.values();
    expect(decodeEpochFile(file, chainId)).toEqual(orderReceipts(batch));
    expect(await publish('stats')).toMatchObject({ published: true });
    expect(await service.certificateWorkStats(agent)).toMatchObject({ presented: 50, completed: 50, failed: 0 });

    chain.now += 25n * BigInt(hour);
    expect(await client(key, batch).flush()).toEqual(expected('duplicate'));
    expect(await publish('epoch')).toEqual({ published: false });
    expect(await publish('stats')).toEqual({ published: false });
  });

  it('returns ordered machine reasons and accepts other items in a mixed batch (ac-invalid-receipts)', async () => {
    const presented = await signed(1, 1);
    const completed = await signed(1, 2);
    const otherPresented = await signed(2, 1);
    const values = [
      await signed(3, 1, { acceptor }, strangerKey),
      presented,
      await signed(4, 1, {}, strangerKey),
      await signed(5, 1, { timestamp: startTime - 24 * hour - 1 }),
      await signed(6, 3),
      completed,
      await signed(1, 3),
      await signed(7, 1, { timestamp: startTime + 301 }),
      otherPresented,
      await signed(2, 3, { certificateUid: hex(63) }),
      await signed(1, 1, { timestamp: startTime + 1 }),
      { receiptId: hex(100) },
      await signed(8, 1, { timestamp: startTime + 300 }),
    ];
    const response = await post(values);
    expect(response.status).toBe(200);
    const statuses = [
      'bad_signature', 'accepted', 'acceptor_not_allowed', 'stale_timestamp', 'outcome_without_presented',
      'accepted', 'conflicting_outcome', 'future_timestamp', 'accepted', 'outcome_mismatch',
      'conflicting_receipt', 'malformed', 'accepted',
    ];
    expect(await response.json()).toEqual({ results: values.map(({ receiptId }, index) => {
      const status = statuses[index];
      return status === 'accepted' ? { receiptId, status } : { receiptId, status: 'invalid', reason: status };
    }) });
    expect((await post(Array.from({ length: 101 }, () => presented))).status).toBe(400);
    expect((await app.request('/receipts', { method: 'POST', body: 'null' })).status).toBe(400);
  });

  it('acknowledges exactly one copy when simultaneous requests contain the same receipt', async () => {
    const receipt = await signed(1, 1);
    const responses = await Promise.all([post([receipt]), post([receipt])]);
    const results = await Promise.all(responses.map((response) => response.json()));
    expect(results.flatMap(({ results }) => results.map(({ status }: { status: string }) => status)).sort())
      .toEqual(['accepted', 'duplicate']);
    expect(await publish('epoch')).toMatchObject({ count: 1 });
  });

  it('rejects invalid signatures and unknown acceptors without reading receipt storage', async () => {
    const forged = await signed(1, 1, { acceptor }, strangerKey);
    const unlisted = await signed(2, 1, {}, strangerKey);
    const read = vi.spyOn(stores.private, 'read');
    const response = await post([forged, unlisted]);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [
      { receiptId: forged.receiptId, status: 'invalid', reason: 'bad_signature' },
      { receiptId: unlisted.receiptId, status: 'invalid', reason: 'acceptor_not_allowed' },
    ] });
    expect(read).not.toHaveBeenCalled();
  });

  it('rejects bodies over 128 KiB before reading receipt storage', async () => {
    const read = vi.spyOn(stores.private, 'read');
    const response = await post(['x'.repeat(128 * 1024)]);
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ error: { code: 'payload_too_large' } });
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps an interrupted intake eligible for a retry before closing an epoch', async () => {
    const receipt = await signed(1, 1);
    const create = stores.private.create.bind(stores.private);
    const failReceipt = vi.spyOn(stores.private, 'create').mockImplementation(async (path, value) => {
      if (path.includes('/by-id/')) throw new Error('Receipt storage temporarily unavailable');
      return create(path, value);
    });
    expect((await post([receipt])).status).toBe(503);
    expect(await publish('epoch')).toEqual({ published: false });
    expect(chain.txCount).toBe(0);
    failReceipt.mockRestore();

    expect(await client(key, [receipt]).flush()).toEqual([{ receiptId: receipt.receiptId, status: 'accepted' }]);
    expect(await publish('epoch')).toMatchObject({ count: 1 });
  });
});

describe('epoch publication', () => {
  it('counts presentations across confirmed batches, including older batch metadata', async () => {
    async function presentationTotal() {
      const response = await app.request('/receipts/presentations');
      expect(response.status).toBe(200);
      return (await response.json()).presented;
    }

    expect(await presentationTotal()).toBe(0);
    const sdk = client();
    const first = await sdk.presented(input(1));
    await sdk.outcome('completed', first);
    await sdk.flush();
    expect(await presentationTotal()).toBe(0);

    for (const job of [2, 3]) {
      const { epochId } = await publish('epoch');
      const path = `${storePrefix}epochs/${epochId}.json`;
      const { presentedThroughEpoch, ...legacy } = JSON.parse(stores.private.entries.get(path)!);
      expect(presentedThroughEpoch).toBe(job - 1);
      stores.private.entries.set(path, JSON.stringify(legacy));
      chain.now += BigInt(hour);
      const pending = await sdk.presented(input(job));
      await sdk.outcome('failed', pending);
      await sdk.flush();
      expect(await presentationTotal()).toBe(job - 1);
    }

    await publish('epoch');
    expect(await presentationTotal()).toBe(3);
    expect(await publish('epoch')).toEqual({ published: false });
    expect(await presentationTotal()).toBe(3);
  });

  it('publishes ordered signed receipts, one Batch, and no empty transaction (ac-epoch-published)', async () => {
    const sdk = client();
    const first = await sdk.presented(input(1, hex(61)));
    await sdk.outcome('failed', first);
    await sdk.presented(input(2, hex(60)));
    const batch = sdk.pending();
    await sdk.flush();

    const { epochId: id, batchUid } = await publish('epoch');
    expect(id).toBe(epochId(startTime - hour));
    const [record] = bySchema(schemaUids.receiptBatch);
    expect(bySchema(schemaUids.receiptBatch)).toHaveLength(1);
    expect(record).toMatchObject({ uid: batchUid, refUID: ZERO_BYTES32, recipient: '0x' + '0'.repeat(40) });
    const data = decodeReceiptBatch(record.data);
    expect(data).toMatchObject({ epochStart: BigInt(startTime - hour), epochEnd: BigInt(startTime), count: 3n });
    expect(data.dataUri).toBe(`${publicOrigin}/${storePrefix}epochs/epoch-${id}.jsonl.gz`);
    const file = files.get(data.dataUri)!;
    expect(decodeEpochFile(file, chainId)).toEqual(orderReceipts(batch));
    expect(data.dataHash).toBe(keccak256(file));
    expect([...stores.private.entries.keys()].filter((path) => path.startsWith(storePrefix + 'pending/'))).toEqual([]);

    chain.now += BigInt(hour);
    expect(await publish('epoch')).toEqual({ published: false });
    expect(chain.txCount).toBe(1);
  });

  it('keeps a late receipt timestamp in the next epoch (ac-late-receipt)', async () => {
    const sdk = client();
    await sdk.presented(input(1));
    await sdk.flush();
    const first = await publish('epoch');

    chain.now += BigInt(hour);
    const timestamp = Number(chain.now) - 23 * hour;
    const late = await sdk.presented({ ...input(2), timestamp });
    expect(await sdk.flush()).toEqual([{ receiptId: late.receiptId, status: 'accepted' }]);
    const second = await publish('epoch');
    expect(second.epochId).not.toBe(first.epochId);
    const batch = decodeReceiptBatch(chain.store.get(second.batchUid)!.data);
    expect(batch.epochStart).toBe(BigInt(startTime));
    expect(decodeEpochFile(files.get(batch.dataUri)!, chainId)).toEqual([late]);
  });

  it('returns pending, a proof tied to Batch, and grouped certificate history (ac-proof-verifies)', async () => {
    const sdk = client();
    const presented = await sdk.presented(input(1));
    const failed = await sdk.outcome('failed', presented);
    const other = await sdk.presented(input(2, hex(61)));
    await sdk.flush();
    const proofPath = `/receipts/${presented.receiptId}/proof`;
    const historyPath = `/certificates/${presented.certificateUid}/receipts`;
    expect(await (await app.request(proofPath)).json()).toEqual({ status: 'pending' });
    expect((await app.request(`/receipts/${hex(100)}/proof`)).status).toBe(404);
    expect(await (await app.request(historyPath)).json()).toEqual({ epochs: [] });

    const { epochId, batchUid } = await publish('epoch');
    const { root, dataUri } = decodeReceiptBatch(chain.store.get(batchUid)!.data);
    const published = await (await app.request(proofPath)).json();
    expect(published).toMatchObject({ status: 'published', epochId, batchUid, root, dataUri, leaf: receiptLeaf(presented) });
    expect(verifyMerkleProof(receiptLeaf(presented), published.proof, published.root)).toBe(true);
    expect(verifyMerkleProof(receiptLeaf({ ...presented, timestamp: presented.timestamp + 1 }), published.proof, published.root))
      .toBe(false);

    expect(await (await app.request(historyPath)).json()).toEqual({ epochs: [epochId] });
    const history = await (await app.request(`${historyPath}?epoch=${epochId}`)).json();
    expect(history).toMatchObject({ epochId, batchUid, root, dataUri, receipts: orderReceipts([presented, failed]) });
    expect(history.receipts.map((row: { receiptId: Hex }) => row.receiptId)).not.toContain(other.receiptId);
    for (const row of history.receipts) expect(verifyMerkleProof(receiptLeaf(row), row.proof, history.root)).toBe(true);
    expect((await app.request(`${historyPath}?epoch=2026-01-01T00`)).status).toBe(404);
  });

  it('resumes the saved draft, then the confirmed Batch, after storage failures', async () => {
    const sdk = client();
    const first = await sdk.presented(input(1));
    await sdk.flush();
    const originalPublisher = publishFile;
    const newFileHashes: Hex[] = [];
    publishFile = async (path, bytes) => {
      newFileHashes.push(keccak256(bytes));
      await originalPublisher(path, gzipSync(gunzipSync(bytes), { level: 0 }));
      throw new Error('Lost response after uploading the epoch file');
    };
    expect((await cron('epoch')).status).toBe(503);
    expect(chain.txCount).toBe(0);
    const [existingFile] = files.values();
    const storedHash = keccak256(existingFile);
    expect(storedHash).not.toBe(newFileHashes[0]);

    const second = await sdk.presented(input(2));
    await sdk.flush();
    publishFile = originalPublisher;
    const create = stores.private.create.bind(stores.private);
    const failProof = vi.spyOn(stores.private, 'create').mockImplementation(async (path, value) => {
      if (path.includes('/proofs/')) throw new Error('Proof storage temporarily unavailable');
      return create(path, value);
    });
    restart();
    expect((await cron('epoch')).status).toBe(503);
    expect(chain.txCount).toBe(1);
    const [batch] = bySchema(schemaUids.receiptBatch);
    expect(decodeReceiptBatch(batch.data).dataHash).toBe(storedHash);
    expect(await (await app.request(`/receipts/${first.receiptId}/proof`)).json()).toEqual({ status: 'pending' });
    failProof.mockRestore();

    const id = epochId(startTime - hour);
    const metaPath = `${storePrefix}epochs/${id}.json`;
    const savedMeta = stores.private.entries.get(metaPath)!;
    stores.private.entries.set(metaPath, JSON.stringify({ ...JSON.parse(savedMeta), root: hex(200) }));
    restart();
    const mismatch = await cron('epoch');
    expect(mismatch.status).toBe(503);
    expect(await mismatch.json()).toMatchObject({ error: { message: 'The rebuilt epoch root does not match the confirmed Batch' } });
    expect(await (await app.request(`/receipts/${first.receiptId}/proof`)).json()).toEqual({ status: 'pending' });
    expect(stores.private.entries.has(`${storePrefix}pending/${first.receiptId}`)).toBe(true);
    stores.private.entries.set(metaPath, savedMeta);

    restart();
    expect(await publish('epoch')).toMatchObject({ published: true, count: 1 });
    expect(chain.txCount).toBe(1);
    expect(await (await app.request(`/receipts/${first.receiptId}/proof`)).json()).toMatchObject({ status: 'published' });

    chain.now += BigInt(hour);
    expect(await publish('epoch')).toMatchObject({ published: true, count: 1 });
    const [firstFile, secondFile] = [...files.values()].map((bytes) => decodeEpochFile(bytes, chainId));
    expect(firstFile).toEqual([first]);
    expect(secondFile).toEqual([second]);
  });

  it('rejects a stored epoch file with different signed receipts before sending a Batch', async () => {
    await post([await signed(1, 1)]);
    const wrongFile = encodeEpochFile([await signed(2, 1)]);
    files.set(`${publicOrigin}/${storePrefix}epochs/epoch-${epochId(startTime - hour)}.jsonl.gz`, wrongFile);
    const response = await cron('epoch');
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { message: 'The stored epoch file does not match the saved draft' } });
    expect(chain.txCount).toBe(0);
  });
});

describe('daily Stats', () => {
  it('publishes changed certificate and issuer totals in one tx per day (ac-daily-stats)', async () => {
    const master = issueMaster();
    const first = issueAgent(master);
    const second = issueAgent(master);
    const unchanged = issueAgent(master);
    const otherMaster = issueMaster();
    issueAgent(otherMaster); // Same issuer, other Master: outside this Issuer Stats entry.
    await chain.revoke(schemaUids.agent, unchanged);
    expect(await service.certificateWorkStats(first)).toBeNull();
    expect(await service.issuerWorkStats(master)).toBeNull();

    const sdk = client();
    const firstPresented = await sdk.presented(input(1, first));
    await sdk.outcome('completed', firstPresented);
    await sdk.flush();
    await publish('epoch');
    chain.now += BigInt(hour);
    await sdk.presented(input(2, second));
    await sdk.flush();
    await publish('epoch');

    const multi = vi.spyOn(chain, 'multiAttest');
    const beforeStats = chain.txCount;
    expect(await publish('stats')).toMatchObject({ published: true, upToEpoch: Number(chain.now) });
    expect(chain.txCount).toBe(beforeStats + 1);
    expect(multi).toHaveBeenCalledTimes(1);
    expect(multi.mock.calls[0][0].map(({ schema, items }) => [schema, items.length]))
      .toEqual([[schemaUids.certificateStats, 2], [schemaUids.issuerStats, 1]]);
    const oldSecondStats = await service.certificateWorkStats(second);
    expect(oldSecondStats).toMatchObject({ presented: 1, completed: 0, failed: 0 });
    expect(await service.issuerWorkStats(master)).toMatchObject({ issued: 3, presented: 2, completed: 1, failed: 0 });

    chain.now += 24n * BigInt(hour);
    const next = client(secondKey);
    await next.outcome('failed', await next.presented(input(3, first)));
    await next.flush();
    await publish('epoch');

    const normalCreate = stores.private.create.bind(stores.private);
    // Simulate Blob becoming unavailable after EAS has returned the confirmed transaction.
    const stateWrite = vi.spyOn(stores.private, 'create').mockImplementation(async (path, value) => {
      if (path.includes('/stats/certificate/')) throw new Error('Stats storage temporarily unavailable');
      return normalCreate(path, value);
    });
    expect((await cron('stats')).status).toBe(503);
    expect(multi).toHaveBeenCalledTimes(2);
    stateWrite.mockRestore();
    restart();
    expect(await publish('stats')).toMatchObject({ published: true, upToEpoch: Number(chain.now) });
    expect(multi).toHaveBeenCalledTimes(2);
    expect(multi.mock.calls[1][0].map(({ items }) => items.map(({ refUID }) => refUID)))
      .toEqual([[first], [master]]);

    const firstStats = await service.certificateWorkStats(first);
    expect(firstStats).toMatchObject({
      presented: 2, completed: 1, failed: 1, upToEpoch: Number(chain.now),
      byAcceptor: {
        [acceptor]: { presented: 1, completed: 1, failed: 0 },
        [secondAcceptor]: { presented: 1, completed: 0, failed: 1 },
      },
    });
    expect(decodeCertificateStats(chain.store.get(firstStats!.statsUid)!.data))
      .toEqual({ presented: 2n, completed: 1n, failed: 1n, upToEpoch: chain.now });
    expect(await service.certificateWorkStats(second)).toEqual(oldSecondStats);
    expect(await service.certificateWorkStats(unchanged)).toBeNull();
    expect(await service.issuerWorkStats(otherMaster)).toBeNull();
    const issuerStats = await service.issuerWorkStats(master);
    expect(issuerStats).toMatchObject({ issued: 3, presented: 3, completed: 1, failed: 1 });
    expect(decodeIssuerStats(chain.store.get(issuerStats!.statsUid)!.data))
      .toEqual({ issued: 3n, presented: 3n, completed: 1n, failed: 1n });
    expect(await publish('stats')).toEqual({ published: false });
    expect(multi).toHaveBeenCalledTimes(2);
    stores.private.readUnavailable = true;
    await expect(service.certificateWorkStats(first)).rejects.toBeInstanceOf(ReceiptStoreUnavailable);
    await expect(service.issuerWorkStats(master)).rejects.toBeInstanceOf(ReceiptStoreUnavailable);
  });

  it('retries the failed Stats chunk without writing the confirmed chunk again', async () => {
    const master = issueMaster();
    const sdk = client();
    for (let job = 1; job <= 200; job++) await sdk.presented(input(job, issueAgent(master)));
    await sdk.flush();
    await publish('epoch');
    const multiAttest = chain.multiAttest.bind(chain);
    const multi = vi.spyOn(chain, 'multiAttest')
      .mockImplementationOnce(multiAttest)
      .mockRejectedValueOnce(new ChainError('Stats transaction temporarily unavailable'));

    expect((await cron('stats')).status).toBe(502);
    expect(bySchema(schemaUids.certificateStats)).toHaveLength(200);
    expect(bySchema(schemaUids.issuerStats)).toHaveLength(0);
    restart();
    expect(await publish('stats')).toMatchObject({ published: true, txHashes: [expect.any(String), expect.any(String)] });
    expect(multi.mock.calls.map(([requests]) => requests.reduce((sum, { items }) => sum + items.length, 0)))
      .toEqual([200, 1, 1]);
    expect(bySchema(schemaUids.certificateStats)).toHaveLength(200);
    expect(await service.issuerWorkStats(master)).toMatchObject({ issued: 200, presented: 200 });
  }, 15_000);
});

describe('receipt routes availability', () => {
  it('requires the cron bearer token before running a job', async () => {
    for (const kind of ['epoch', 'stats']) {
      const path = `/internal/receipts/${kind}`;
      expect((await app.request(path)).status).toBe(401);
      expect((await app.request(path, { headers: { authorization: `Bearer ${config.adminToken}` } })).status).toBe(401);
      expect(await publish(kind as 'epoch' | 'stats')).toEqual({ published: false });
    }
    expect(chain.txCount).toBe(0);
  });

  it('answers receipts_unavailable if the schema or the stores are missing', async () => {
    const apps = [
      createApp({ config, chain, manifestStores: stores, cronSecret: cronToken }),
      createApp({
        config: { ...config, schemaUids: { ...schemaUids, receiptBatch: undefined } },
        chain, manifestStores: stores, receipts: service, cronSecret: cronToken,
      }),
    ];
    for (const disabled of apps) {
      const responses = await Promise.all([
        disabled.request('/receipts', { method: 'POST', body: '{"receipts":[]}' }),
        disabled.request(`/receipts/${hex(1)}/proof`),
        disabled.request(`/certificates/${hex(2)}/receipts`),
        disabled.request('/internal/receipts/epoch', { headers: { authorization: `Bearer ${cronToken}` } }),
        disabled.request('/internal/receipts/stats', { headers: { authorization: `Bearer ${cronToken}` } }),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({ error: { code: 'receipts_unavailable' } });
      }
    }
  });
});
