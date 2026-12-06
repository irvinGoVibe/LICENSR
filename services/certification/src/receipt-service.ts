import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Hex } from 'viem';
import { ZERO_BYTES32 } from './sdk.js';
import type { ReceiptResult } from './acceptor-receipts.js';
import { BASE, DEFAULT_RECEIPT_EPOCH_SECONDS, type AppConfig } from './config.js';
import { ChainError, type AttestParams, type Attestation, type Chain, type MultiWriteResult } from './eas.js';
import { easIssuerIndexer, type IssuerIndexer } from './holders.js';
import { ReceiptStoreUnavailable, receiptStore, type ReceiptStores } from './receipt-store.js';
import {
  buildEpoch, decodeEpochFile, epochDataHash, epochFileName, epochId, parseSignedReceipt, receiptId, receiptLeaf,
  verifyReceiptSignature,
  type SignedReceipt,
} from './receipts.js';
import { encodeCertificateStats, encodeIssuerStats, encodeReceiptBatch } from './schemas.js';
import { eq, verifyChain } from './verify.js';

export { ReceiptStoreUnavailable } from './receipt-store.js';

const MAX_RECEIPTS = 100;
const RECEIPT_BODY_LIMIT = 128 * 1024;
const MAX_AGE = 24 * 60 * 60;
const CLOCK_TOLERANCE = 5 * 60;
const IO_CONCURRENCY = 32;
const ACCREDITATION_READ_BUDGET_MS = 6_000;
const MAX_STATS_PER_TX = 200;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const UID = /^0x[0-9a-f]{64}$/i;
const EPOCH_ID = /^\d{4}-\d{2}-\d{2}T\d{2}(?:-\d{16})?$/;

interface Counts {
  presented: number;
  completed: number;
  failed: number;
}
interface CertificateCounts extends Counts {
  byAcceptor: Record<string, Counts>;
}
export interface CertificateWorkStats extends CertificateCounts {
  upToEpoch: number;
  statsUid: string;
}
export interface IssuerWorkStats extends Counts {
  issued: number;
  statsUid: string;
}
interface StoredReceipt {
  attempt: string;
  receipt: SignedReceipt;
}
interface EpochDraft {
  epochId: string;
  epochStart: number;
  epochEnd: number;
  receiptIds: Hex[];
}
interface PublishedProof {
  epochId: string;
  batchUid: string;
  root: Hex;
  leaf: Hex;
  proof: Hex[];
  dataUri: string;
}
interface EpochMeta extends Omit<EpochDraft, 'receiptIds'> {
  batchUid: string;
  txHash: string;
  dataUri: string;
  root: Hex;
  count: number;
  dataHash: Hex;
  certificates: Record<string, { receiptIds: Hex[]; counts: CertificateCounts }>;
  presentedThroughEpoch?: number;
}
interface StatsPlan {
  epochId: string;
  upToEpoch: number;
  certificates: { uid: string; counts: CertificateCounts }[];
  issuers: { uid: string; counts: Counts & { issued: number } }[];
}
interface ReceiptServiceOptions {
  config: AppConfig;
  chain: Chain;
  stores: ReceiptStores;
  now?: () => bigint;
  issuerIndexer?: IssuerIndexer;
}

const counts = (): Counts => ({ presented: 0, completed: 0, failed: 0 });
const certificateCounts = (): CertificateCounts => ({ ...counts(), byAcceptor: {} });

function addCounts(total: Counts, delta: Counts) {
  total.presented += delta.presented;
  total.completed += delta.completed;
  total.failed += delta.failed;
}

function addCertificateCounts(total: CertificateCounts, delta: CertificateCounts) {
  addCounts(total, delta);
  for (const [acceptor, value] of Object.entries(delta.byAcceptor))
    addCounts(total.byAcceptor[acceptor] ??= counts(), value);
}

const countData = ({ presented, completed, failed }: Counts) => ({
  presented: BigInt(presented), completed: BigInt(completed), failed: BigInt(failed),
});

async function mapBounded<T, R>(values: readonly T[], map: (value: T) => Promise<R>): Promise<R[]> {
  const result: R[] = [];
  for (let offset = 0; offset < values.length; offset += IO_CONCURRENCY) {
    const batch = await Promise.allSettled(values.slice(offset, offset + IO_CONCURRENCY).map(map));
    for (const item of batch) {
      if (item.status === 'rejected') throw item.reason;
      result.push(item.value);
    }
  }
  return result;
}

function attestation(schema: string, refUID: string, data: string): AttestParams {
  return { schema, refUID, data, recipient: ZERO_ADDRESS, expirationTime: 0n };
}

function inputId(value: unknown): Hex {
  const id = (value as { receiptId?: unknown } | null)?.receiptId;
  return typeof id === 'string' && UID.test(id) ? id.toLowerCase() as Hex : ZERO_BYTES32 as Hex;
}

const invalid = (receiptId: Hex, reason: string): ReceiptResult => ({ receiptId, status: 'invalid', reason });

const receiptPath = (id: Hex) => `by-id/${id}.json`;
const pendingPath = (id: Hex) => `pending/${id}`;
const proofPath = (id: Hex) => `proofs/${id}.json`;
const epochPath = (id: string) => `epochs/${id}.json`;
const certificateHistory = (uid: string) => `certificates/${uid}/`;
const workStatsPath = (kind: 'certificate' | 'issuer', uid: string) => `stats/${kind}/${uid}/`;

export function createReceiptService({
  config, chain, stores,
  now = () => BigInt(Math.floor(Date.now() / 1000)),
  issuerIndexer = easIssuerIndexer([config.schemaUids.agent]),
}: ReceiptServiceOptions) {
  const chainId = Number(BASE.chainId);
  const store = receiptStore(stores, chainId);
  const acceptors = new Set(config.receiptAcceptors ?? []);
  const internalBindings = new Set(config.receiptInternalBindings ?? []);
  const internalAccreditations = new Map<string, Set<string>>();
  for (const pair of config.receiptInternalAccreditations ?? []) {
    const [acceptor, accreditation] = pair.split(':');
    const scopes = internalAccreditations.get(acceptor) ?? new Set<string>();
    scopes.add(accreditation);
    internalAccreditations.set(acceptor, scopes);
  }
  const interval = config.receiptEpochSeconds ?? DEFAULT_RECEIPT_EPOCH_SECONDS;
  const uids = config.schemaUids;

  function accreditationLookup(checkedAt: bigint): (uid: string) => Promise<string | null> {
    const attestations = new Map<string, Promise<Attestation | null>>();
    const accreditedUnder = new Map<string, Promise<string | null>>();
    let budget: AbortSignal | undefined;
    let deadline: Promise<never> | undefined;
    const timeoutError = () => new ChainError('Accreditation read timed out');

    function read(uid: string): Promise<Attestation | null> {
      if (budget?.aborted) throw timeoutError();
      const key = uid.toLowerCase();
      const pending = attestations.get(key) ?? chain.getAttestation(key);
      attestations.set(key, pending);
      return pending;
    }

    async function verify(uid: string): Promise<string | null> {
      const agent = await read(uid);
      if (!agent || !eq(agent.schema, uids.agent)) return null;
      const master = await read(agent.refUID);
      if (!master || !eq(master.schema, uids.master)) return null;
      const accreditation = await read(master.refUID);
      if (!accreditation) return null;
      const result = verifyChain({ accreditation, master, agent }, {
        licensrAddress: config.licensrAddress, schemaUids: uids, now: checkedAt,
      });
      return result.status === 'valid' ? accreditation.uid.toLowerCase() : null;
    }

    return (uid) => {
      const signal = budget ??= AbortSignal.timeout(ACCREDITATION_READ_BUDGET_MS);
      if (signal.aborted) return Promise.reject(timeoutError());
      deadline ??= new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(timeoutError()), { once: true });
      });
      const pending = accreditedUnder.get(uid) ?? verify(uid);
      accreditedUnder.set(uid, pending);
      return Promise.race([pending, deadline]);
    };
  }

  async function requireObject<T>(path: string): Promise<T> {
    const value = await store.read<T>(path);
    if (value === null) throw new ReceiptStoreUnavailable(`A receipt record is missing at ${path}`);
    return value;
  }

  async function versions(prefix: string) {
    return (await store.paths(prefix)).map((path) => path.slice(prefix.length, -'.json'.length)).sort();
  }

  async function receive(
    receipt: SignedReceipt, presentedId: Hex, nowSeconds: number, accreditedUnder: (uid: string) => Promise<string | null>,
  ): Promise<ReceiptResult> {
    const { receiptId: id } = receipt;
    if (!await verifyReceiptSignature(chainId, receipt)) return invalid(id, 'bad_signature');
    if (!acceptors.has(receipt.acceptor)) return invalid(id, 'acceptor_not_allowed');

    const path = receiptPath(id);
    const existing = await store.read<StoredReceipt>(path);
    if (existing && JSON.stringify(existing.receipt) === JSON.stringify(receipt)) {
      return { receiptId: id, status: 'duplicate' };
    }

    if (receipt.timestamp < nowSeconds - MAX_AGE) return invalid(id, 'stale_timestamp');
    if (receipt.timestamp > nowSeconds + CLOCK_TOLERANCE) return invalid(id, 'future_timestamp');

    let observedInternally = false;
    if (receipt.agentSigHash === ZERO_BYTES32) {
      const allowed = internalAccreditations.get(receipt.acceptor);
      if (allowed) {
        // Accreditation is authoritative for this signer, including certificates from the legacy list.
        if (receipt.kind === 1) return invalid(id, 'malformed');
        try {
          const accreditation = await accreditedUnder(receipt.certificateUid);
          if (!accreditation || !allowed.has(accreditation)) return invalid(id, 'outcome_without_presented');
        } catch (error) {
          if (!(error instanceof ChainError)) throw error;
          return invalid(id, 'certificate_unavailable');
        }
        observedInternally = true;
      } else {
        observedInternally = internalBindings.has(`${receipt.acceptor}:${receipt.certificateUid}`);
      }
    }
    if (observedInternally && receipt.kind === 1) return invalid(id, 'malformed');
    if (receipt.kind !== 1 && !observedInternally) {
      const presented = (await store.read<StoredReceipt>(receiptPath(presentedId)))?.receipt;
      if (!presented) return invalid(id, 'outcome_without_presented');
      if (presented.certificateUid !== receipt.certificateUid || presented.jobIdHash !== receipt.jobIdHash
        || presented.agentSigHash !== receipt.agentSigHash) return invalid(id, 'outcome_mismatch');
    }
    const conflict = () => invalid(id, receipt.kind === 1 ? 'conflicting_receipt' : 'conflicting_outcome');
    if (existing) return conflict();

    // The marker must exist before the receipt can be acknowledged or discovered as presented.
    // A crash here leaves a marker that cron skips until the SDK retries.
    await store.create(pendingPath(id), true);
    const attempt = randomUUID();
    const winner = await store.create<StoredReceipt>(path, { attempt, receipt });
    if (winner.attempt === attempt) return { receiptId: id, status: 'accepted' };
    if (JSON.stringify(winner.receipt) === JSON.stringify(receipt)) return { receiptId: id, status: 'duplicate' };
    return conflict();
  }

  async function intake(values: unknown[]) {
    const results: ReceiptResult[] = Array.from({ length: values.length });
    const groups = new Map<Hex, { index: number; receipt: SignedReceipt }[]>();
    for (const [index, value] of values.entries()) {
      const receipt = parseSignedReceipt(value, chainId);
      if (typeof receipt === 'string') {
        results[index] = invalid(inputId(value), 'malformed');
        continue;
      }
      const presentedId = receipt.kind === 1
        ? receipt.receiptId : receiptId(chainId, receipt.acceptor, receipt.requestHash, 'presented');
      const group = groups.get(presentedId) ?? [];
      group.push({ index, receipt });
      groups.set(presentedId, group);
    }
    // Different requests can use Blob concurrently; preserve the order of presented
    // and outcomes for the same request, including when the batch has both.
    const checkedAt = now();
    const nowSeconds = Number(checkedAt);
    const accreditedUnder = accreditationLookup(checkedAt);
    await mapBounded([...groups], async ([presentedId, group]) => {
      for (const { index, receipt } of group) results[index] = await receive(receipt, presentedId, nowSeconds, accreditedUnder);
    });
    return { results };
  }

  async function pendingReceipts() {
    const paths = await store.paths('pending/');
    const stored = await mapBounded(paths, async (path) => {
      const id = path.slice('pending/'.length) as Hex;
      if (await store.read<PublishedProof>(proofPath(id))) {
        await store.remove(path);
        return null;
      }
      return store.read<StoredReceipt>(receiptPath(id));
    });
    return new Map(stored.filter((entry) => entry !== null).map(({ receipt }) => [receipt.receiptId, receipt]));
  }

  async function buildDraft(receiptIds: Hex[], snapshot?: Map<Hex, SignedReceipt>) {
    const receipts = await mapBounded(receiptIds, async (id) =>
      snapshot?.get(id) ?? (await requireObject<StoredReceipt>(receiptPath(id))).receipt);
    return buildEpoch(receipts);
  }

  function epochCertificates(ordered: SignedReceipt[]): EpochMeta['certificates'] {
    const certificates: EpochMeta['certificates'] = {};
    for (const receipt of ordered) {
      const entry = certificates[receipt.certificateUid] ??= { receiptIds: [], counts: certificateCounts() };
      entry.receiptIds.push(receipt.receiptId);
      const field = receipt.kind === 1 ? 'presented' : receipt.kind === 2 ? 'completed' : 'failed';
      entry.counts[field]++;
      (entry.counts.byAcceptor[receipt.acceptor] ??= counts())[field]++;
    }
    return certificates;
  }

  function presentationsInEpoch(certificates: EpochMeta['certificates']) {
    return Object.values(certificates).reduce((total, entry) => total + entry.counts.presented, 0);
  }

  async function presentationsThroughEpoch(epochIds: string[], latest: EpochMeta | null) {
    if (!latest) return 0;
    if (latest.presentedThroughEpoch !== undefined) return latest.presentedThroughEpoch;

    // Older confirmed epochs predate the cumulative count.
    const earlier = await mapBounded(epochIds.slice(0, -1), async (id) =>
      presentationsInEpoch((await requireObject<EpochMeta>(epochPath(id))).certificates));
    return earlier.reduce((total, count) => total + count, presentationsInEpoch(latest.certificates));
  }

  async function publishedPresentationCount() {
    const epochIds = await versions('epochs/');
    const latest = epochIds.at(-1);
    const epoch = latest ? await requireObject<EpochMeta>(epochPath(latest)) : null;
    return { presented: await presentationsThroughEpoch(epochIds, epoch) };
  }

  async function finishEpoch(meta: EpochMeta, built: ReturnType<typeof buildEpoch>) {
    const { epochId: id, batchUid, root, dataUri } = meta;
    if (built.root !== root) throw new ReceiptStoreUnavailable('The rebuilt epoch root does not match the confirmed Batch');
    await mapBounded(built.ordered, async (receipt) => {
      const receiptId = receipt.receiptId;
      await store.create<PublishedProof>(proofPath(receiptId), {
        epochId: id, batchUid, root, leaf: receiptLeaf(receipt), proof: built.proofs.get(receiptId)!, dataUri,
      });
      await store.remove(pendingPath(receiptId));
    });
    await mapBounded(Object.keys(meta.certificates), (uid) =>
      store.create(certificateHistory(uid) + id + '.json', true));
    await store.create(`epoch-finalized/${id}.json`, true);
    return { published: true as const, epochId: id, batchUid, count: meta.count };
  }

  async function publishEpochFile(id: string, built: ReturnType<typeof buildEpoch>) {
    const { dataUri, bytes } = await store.publishEpochFile(epochFileName(id), built.file);
    const dataHash = bytes === built.file ? built.dataHash : epochDataHash(bytes);
    if (dataHash !== built.dataHash) {
      // A different gzip encoder can produce different bytes for the same signed receipts.
      let stored: SignedReceipt[];
      try {
        stored = decodeEpochFile(bytes, chainId);
      } catch (cause) {
        throw new ReceiptStoreUnavailable('The stored epoch file cannot be decoded', { cause });
      }
      if (!isDeepStrictEqual(stored, built.ordered))
        throw new ReceiptStoreUnavailable('The stored epoch file does not match the saved draft');
    }
    return { dataUri, dataHash };
  }

  async function publishEpoch() {
    if (!uids.receiptBatch) throw new ReceiptStoreUnavailable('The Receipt Batch schema is unavailable');
    const epochIds = await versions('epochs/');
    const lastId = epochIds.at(-1);
    const last = lastId ? await requireObject<EpochMeta>(epochPath(lastId)) : null;
    if (last && !await store.read<boolean>(`epoch-finalized/${last.epochId}.json`)) {
      const receiptIds = Object.values(last.certificates).flatMap((entry) => entry.receiptIds);
      return finishEpoch(last, await buildDraft(receiptIds));
    }

    const draftPath = `epoch-drafts/${lastId ?? 'initial'}.json`;
    let draft = await store.read<EpochDraft>(draftPath);
    let snapshot: Map<Hex, SignedReceipt> | undefined;
    if (!draft) {
      const end = Number(now());
      const start = last?.epochEnd ?? Math.max(0, end - interval);
      if (end <= start) return { published: false as const };
      snapshot = await pendingReceipts();
      const receiptIds = [...snapshot.keys()].sort();
      if (!receiptIds.length) return { published: false as const };
      const hour = epochId(start);
      // Protect permanent filenames if shorter intervals put two starts in the same ISO hour.
      const id = lastId?.startsWith(hour) ? `${hour}-${String(start).padStart(16, '0')}` : hour;
      draft = await store.create<EpochDraft>(draftPath, { epochId: id, epochStart: start, epochEnd: end, receiptIds });
    }
    const { epochId: id, epochStart, epochEnd } = draft;
    const built = await buildDraft(draft.receiptIds, snapshot);
    let meta = await store.read<EpochMeta>(epochPath(id));
    if (!meta) {
      const { count, root } = built;
      const certificates = epochCertificates(built.ordered);
      const presentedThroughEpoch = await presentationsThroughEpoch(epochIds, last) + presentationsInEpoch(certificates);
      const { dataUri, dataHash } = await publishEpochFile(id, built);
      // Another instance may have confirmed this exact draft while the file was uploading.
      meta = await store.read<EpochMeta>(epochPath(id));
      if (!meta) {
        const confirmed = await chain.attest(attestation(uids.receiptBatch, ZERO_BYTES32, encodeReceiptBatch({
          epochStart: BigInt(epochStart), epochEnd: BigInt(epochEnd), count: BigInt(count), dataUri, dataHash, root,
        })));
        meta = await store.create<EpochMeta>(epochPath(id), {
          epochId: id, epochStart, epochEnd, batchUid: confirmed.uid, txHash: confirmed.txHash,
          dataUri, dataHash, root, count, certificates, presentedThroughEpoch,
        });
      }
    }
    return finishEpoch(meta, built);
  }

  async function proof(id: Hex) {
    const published = await store.read<PublishedProof>(proofPath(id));
    if (published) return { status: 'published' as const, ...published };
    return await store.read<StoredReceipt>(receiptPath(id)) ? { status: 'pending' as const } : null;
  }

  async function certificateEpochs(uid: string) {
    return { epochs: await versions(certificateHistory(uid)) };
  }

  async function certificateReceipts(uid: string, id: string) {
    const meta = await store.read<EpochMeta>(epochPath(id));
    const ids = meta?.certificates[uid]?.receiptIds;
    if (!meta || !ids) return null;
    const receipts = await mapBounded(ids, async (receiptId) => {
      const { receipt } = await requireObject<StoredReceipt>(receiptPath(receiptId));
      const { leaf, proof } = await requireObject<PublishedProof>(proofPath(receiptId));
      return { ...receipt, leaf, proof };
    });
    return { epochId: id, batchUid: meta.batchUid, root: meta.root, dataUri: meta.dataUri, receipts };
  }

  async function latestStats<T>(prefix: string, through?: string): Promise<T | null> {
    const versionsToRead = await versions(prefix);
    const id = versionsToRead.reverse().find((id) => through === undefined || id <= through);
    return id ? requireObject<T>(prefix + id + '.json') : null;
  }

  /** Published counters. Null means this certificate has no Stats attestation yet. */
  function certificateWorkStats(uid: string) {
    return latestStats<CertificateWorkStats>(workStatsPath('certificate', uid.toLowerCase()));
  }

  function issuerWorkStats(masterUid: string) {
    return latestStats<IssuerWorkStats>(workStatsPath('issuer', masterUid.toLowerCase()));
  }

  async function planStats(lastId: string | undefined): Promise<StatsPlan | null> {
    const epochIds = (await versions('epochs/')).filter((id) => lastId === undefined || id > lastId);
    const newest = epochIds.at(-1);
    if (!newest) return null;
    const delta = new Map<string, CertificateCounts>();
    let upToEpoch = 0;
    for (const id of epochIds) {
      const epoch = await requireObject<EpochMeta>(epochPath(id));
      upToEpoch = epoch.epochEnd;
      for (const [uid, { counts }] of Object.entries(epoch.certificates)) {
        const updated = delta.get(uid) ?? certificateCounts();
        addCertificateCounts(updated, counts);
        delta.set(uid, updated);
      }
    }

    const attestations = new Map<string, Promise<Attestation | null>>();
    function getAttestation(uid: string) {
      const key = uid.toLowerCase();
      const saved = attestations.get(key) ?? chain.getAttestation(key);
      attestations.set(key, saved);
      return saved;
    }
    const changes = await mapBounded([...delta], async ([uid, counts]) => {
      const agent = await getAttestation(uid);
      // Intake accepts the signed event. Only Agent Certificates linked to their
      // issuer's Master Certificate can receive Stats.
      if (agent?.schema.toLowerCase() !== uids.agent.toLowerCase()) return null;
      const master = await getAttestation(agent.refUID);
      if (master?.schema.toLowerCase() !== uids.master.toLowerCase()
        || master.attester.toLowerCase() !== agent.attester.toLowerCase()) return null;
      return { uid, masterUid: master.uid.toLowerCase(), issuer: master.attester.toLowerCase(), counts };
    });
    const certificates: StatsPlan['certificates'] = [];
    const issuerDelta = new Map<string, Counts>();
    const knownAgents = new Map<string, Map<string, string>>();
    await mapBounded(changes, async (change) => {
      if (!change) return;
      const { uid, masterUid, issuer, counts: delta } = change;
      const previous = lastId ? await latestStats<CertificateWorkStats>(workStatsPath('certificate', uid), lastId) : null;
      const total = certificateCounts();
      if (previous) addCertificateCounts(total, previous);
      addCertificateCounts(total, delta);
      certificates.push({ uid, counts: total });
      const updated = issuerDelta.get(masterUid) ?? counts();
      addCounts(updated, delta);
      issuerDelta.set(masterUid, updated);
      const known = knownAgents.get(issuer) ?? new Map<string, string>();
      known.set(uid, masterUid);
      knownAgents.set(issuer, known);
    });

    const issuedByMaster = new Map<string, number>();
    for (const [issuer, agents] of knownAgents) {
      const indexed = await issuerIndexer(issuer);
      await mapBounded(indexed, async ({ uid }) => {
        const agent = await getAttestation(uid);
        if (!agent) throw new ChainError('An indexed Agent Certificate could not be read');
        if (agent.schema.toLowerCase() === uids.agent.toLowerCase() && agent.attester.toLowerCase() === issuer)
          agents.set(uid.toLowerCase(), agent.refUID.toLowerCase());
      });
      for (const masterUid of agents.values()) {
        issuedByMaster.set(masterUid, (issuedByMaster.get(masterUid) ?? 0) + 1);
      }
    }
    const issuers = await mapBounded([...issuerDelta], async ([uid, delta]) => {
      const previous = lastId ? await latestStats<IssuerWorkStats>(workStatsPath('issuer', uid), lastId) : null;
      const total = counts();
      if (previous) addCounts(total, previous);
      addCounts(total, delta);
      return { uid, counts: { ...total, issued: issuedByMaster.get(uid) ?? 0 } };
    });
    certificates.sort((a, b) => a.uid.localeCompare(b.uid));
    issuers.sort((a, b) => a.uid.localeCompare(b.uid));
    return { epochId: newest, upToEpoch, certificates, issuers };
  }

  async function publishStats() {
    const { certificateStats, issuerStats } = uids;
    if (!certificateStats || !issuerStats) throw new ReceiptStoreUnavailable('The Stats schemas are unavailable');
    const lastId = (await versions('stats/checkpoints/')).at(-1);
    const path = `stats/plans/${lastId ?? 'initial'}.json`;
    let plan = await store.read<StatsPlan>(path);
    if (!plan) {
      const next = await planStats(lastId);
      if (!next) return { published: false };
      plan = await store.create(path, next);
    }
    const { epochId: id, upToEpoch } = plan;
    const certificates = plan.certificates.map(({ uid, counts }) => ({
      params: attestation(certificateStats, uid, encodeCertificateStats({ ...countData(counts), upToEpoch: BigInt(upToEpoch) })),
      prefix: workStatsPath('certificate', uid),
      stats: { ...counts, upToEpoch },
    }));
    const issuers = plan.issuers.map(({ uid, counts }) => ({
      params: attestation(issuerStats, uid, encodeIssuerStats({ ...countData(counts), issued: BigInt(counts.issued) })),
      prefix: workStatsPath('issuer', uid),
      stats: counts,
    }));
    const updates = [...certificates, ...issuers];
    const txHashes: string[] = [];
    for (let offset = 0; offset < updates.length; offset += MAX_STATS_PER_TX) {
      const batch = updates.slice(offset, offset + MAX_STATS_PER_TX);
      const path = `stats/transactions/${id}/${offset}.json`;
      let result = await store.read<MultiWriteResult>(path);
      if (!result) {
        const params = batch.map(({ params }) => params);
        const requests = [certificateStats, issuerStats].map((schema) => ({
          schema, items: params.filter((item) => item.schema === schema),
        })).filter(({ items }) => items.length);
        result = await store.create(path, await chain.multiAttest(requests));
      }
      const { uids, txHash } = result;
      txHashes.push(txHash);
      await mapBounded(batch.map((item, index) => ({ ...item, statsUid: uids[index] })), ({ prefix, stats, statsUid }) =>
        store.create(prefix + id + '.json', { ...stats, statsUid }));
    }
    await store.create(`stats/checkpoints/${id}.json`, { upToEpoch });
    return updates.length ? { published: true, upToEpoch, txHashes } : { published: false };
  }

  return { intake, publishEpoch, publishStats, proof, certificateEpochs, certificateReceipts, certificateWorkStats, issuerWorkStats, publishedPresentationCount };
}

export type ReceiptService = ReturnType<typeof createReceiptService>;

function receiptError(c: Context, status: 400 | 401 | 404 | 413 | 503, code: string, message: string) {
  return c.json({ error: { code, message } }, status);
}

export function mountReceiptRoutes(
  app: Hono,
  receipts: ReceiptService | undefined,
  cronSecret: string | undefined,
  write: <T>(run: () => Promise<T>) => Promise<T>,
) {
  const unavailable = (c: Context) => receiptError(c, 503, 'receipts_unavailable', 'Receipts are unavailable');
  const badRequest = (c: Context, message: string) => receiptError(c, 400, 'invalid_request', message);
  const missing = (c: Context) => receiptError(c, 404, 'receipt_not_found', 'No receipt found');

  if (receipts) {
    const limit = bodyLimit({
      maxSize: RECEIPT_BODY_LIMIT,
      onError: (c) => receiptError(c, 413, 'payload_too_large', `body must be at most ${RECEIPT_BODY_LIMIT} bytes`),
    });
    app.post('/receipts', limit, async (c) => {
      const body = await c.req.json<{ receipts?: unknown }>().catch(() => null);
      if (!Array.isArray(body?.receipts) || body.receipts.length > MAX_RECEIPTS)
        return badRequest(c, 'receipts must be an array of at most 100 items');
      return c.json(await receipts.intake(body.receipts));
    });
  } else {
    app.post('/receipts', unavailable);
  }

  app.get('/receipts/presentations', async (c) => {
    if (!receipts) return unavailable(c);
    try {
      const count = await receipts.publishedPresentationCount();
      c.header('Cache-Control', 'public, max-age=0, s-maxage=60');
      return c.json(count);
    } catch (error) {
      if (error instanceof ReceiptStoreUnavailable) return unavailable(c);
      throw error;
    }
  });

  app.get('/receipts/:receiptId/proof', async (c) => {
    if (!receipts) return unavailable(c);
    const id = c.req.param('receiptId').toLowerCase() as Hex;
    if (!UID.test(id)) return missing(c);
    const result = await receipts.proof(id);
    return result ? c.json(result) : missing(c);
  });

  app.get('/certificates/:uid/receipts', async (c) => {
    if (!receipts) return unavailable(c);
    const uid = c.req.param('uid').toLowerCase();
    if (!UID.test(uid)) return badRequest(c, 'uid must be bytes32 hex');
    const id = c.req.query('epoch');
    if (id === undefined) return c.json(await receipts.certificateEpochs(uid));
    if (!EPOCH_ID.test(id)) return badRequest(c, 'epoch must be an epoch ID');
    const result = await receipts.certificateReceipts(uid, id);
    return result ? c.json(result) : missing(c);
  });

  const cron = (method: 'publishEpoch' | 'publishStats') => async (c: Context) => {
    if (!cronSecret || c.req.header('authorization') !== `Bearer ${cronSecret}`)
      return receiptError(c, 401, 'unauthorized', 'missing or invalid cron token');
    if (!receipts) return unavailable(c);
    return c.json(await write(async () => receipts[method]()));
  };
  app.get('/internal/receipts/epoch', cron('publishEpoch'));
  app.get('/internal/receipts/stats', cron('publishStats'));
}
