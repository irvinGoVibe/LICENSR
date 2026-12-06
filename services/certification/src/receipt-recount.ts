import { ZeroAddress } from 'ethers';
import type { Attestation, Chain } from './eas.js';
import { easIssuerIndexer } from './holders.js';
import { buildMerkle, decodeEpochFile, epochDataHash, orderReceipts, receiptLeaf, verifyReceiptSignature } from './receipts.js';
import { decodeCertificateStats, decodeIssuerStats, decodeReceiptBatch } from './schemas.js';
import { ZERO_BYTES32 } from './sdk.js';

export type RecountSchemas = Record<'receiptBatch' | 'certificateStats' | 'issuerStats' | 'agent' | 'master', string>;
type Counts = { presented: bigint; completed: bigint; failed: bigint };
const countFields = ['presented', 'completed', 'failed'] as const;
const emptyCounts = (): Counts => ({ presented: 0n, completed: 0n, failed: 0n });

function compareCounts(actual: Counts, published: Counts) {
  return countFields.flatMap((field) =>
    actual[field] === published[field] ? [] : [`${field}: recounted ${actual[field]}, published ${published[field]}`]);
}

interface RecountOptions {
  chainId: number;
  chain: Pick<Chain, 'getAttestation'>;
  attester: string;
  schemaUids: RecountSchemas;
  indexerUrl: string;
  certificateUid?: string;
  acceptors?: ReadonlySet<string>;
  fetchFn?: typeof fetch;
}

const describe = (error: unknown) => error instanceof Error ? error.message : String(error);

export const recountLimits = [
  'The recount covers attestations discovered by the EAS indexer and files committed by those attestations.',
  'Signatures authenticate acceptor statements. Agent participation and omitted receipts are outside this recount.',
  'Acceptor authorization can be checked against a supplied allowlist. Historical allowlist membership requires independent evidence.',
];

export async function recountReceipts(options: RecountOptions) {
  const { chain, chainId, schemaUids, indexerUrl, attester, fetchFn = fetch, acceptors, certificateUid } = options;
  const reasons: string[] = [];
  const report = {
    chainId, attester, certificateUid, uniqueEpochs: 0, duplicateBatches: 0, receipts: 0,
    certificatesChecked: 0, issuersChecked: 0, allowlistChecked: acceptors !== undefined,
    limits: recountLimits, reasons,
  };
  const batchSchemas = [schemaUids.receiptBatch, schemaUids.certificateStats, schemaUids.issuerStats];
  const batchSchemaSet = new Set(batchSchemas);
  const cache = new Map<string, Promise<Attestation | null>>();
  function lookup(uid: string) {
    const key = uid.toLowerCase();
    const result = cache.get(key) ?? chain.getAttestation(key);
    cache.set(key, result);
    return result;
  }

  try {
    const indexed = await easIssuerIndexer(batchSchemas, indexerUrl, fetchFn)(attester);
    const uids = [...new Set(indexed.map(({ uid }) => uid.toLowerCase()))];
    const batches: Attestation[] = [];
    const certificates = new Map<string, Attestation>();
    const issuers = new Map<string, Attestation>();
    const ambiguous = new Set<string>();

    function keepLatest(rows: Map<string, Attestation>, row: Attestation) {
      const key = row.refUID.toLowerCase();
      const previous = rows.get(key);
      if (row.time === undefined) throw new Error(`Missing on-chain timestamp for ${row.uid}`);
      if (!previous || row.time > previous.time!) {
        rows.set(key, row);
        ambiguous.delete(previous?.uid ?? '');
      } else if (row.time === previous.time && row.data !== previous.data) {
        ambiguous.add(previous.uid);
      }
    }

    for (let offset = 0; offset < uids.length; offset += 20) {
      const rows = await Promise.all(uids.slice(offset, offset + 20).map(lookup));
      for (const [i, row] of rows.entries()) {
        if (!row || row.uid.toLowerCase() !== uids[offset + i]
          || row.attester.toLowerCase() !== attester.toLowerCase()
          || !batchSchemaSet.has(row.schema.toLowerCase())) {
          throw new Error(`Indexed attestation ${uids[offset + i]} does not match EAS`);
        }
        if (row.revocationTime > 0n) continue;
        if (row.recipient.toLowerCase() !== ZeroAddress || row.expirationTime !== 0n) {
          throw new Error(`Unexpected recipient or expiration in attestation ${row.uid}`);
        }
        switch (row.schema.toLowerCase()) {
          case schemaUids.receiptBatch:
            batches.push(row);
            break;
          case schemaUids.certificateStats:
            keepLatest(certificates, row);
            break;
          case schemaUids.issuerStats:
            keepLatest(issuers, row);
            break;
        }
      }
    }

    if (!batches.length) reasons.push('No Receipt Batch attestations found');
    const epochs = new Map<string, ReturnType<typeof decodeReceiptBatch>>();
    const receiptEpochs = new Map<string, string>();
    const countsByCertificate = new Map<string, Map<bigint, Counts>>();
    for (const row of batches) {
      try {
        const batch = decodeReceiptBatch(row.data);
        const { count, dataUri, dataHash, epochStart, epochEnd, root } = batch;
        if (epochStart >= epochEnd || count === 0n) throw new Error('Invalid epoch range or count');
        const url = new URL(dataUri);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Unsupported dataUri protocol');
        const response = await fetchFn(url, { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error(`dataUri returned HTTP ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (epochDataHash(bytes) !== dataHash) throw new Error('dataHash mismatch');

        const previous = epochs.get(dataHash);
        if (previous) {
          if (previous.epochStart !== epochStart || previous.epochEnd !== epochEnd
            || previous.root !== root || previous.count !== count) throw new Error('Conflicting metadata for duplicate dataHash');
          report.duplicateBatches++;
          continue;
        }

        const receipts = decodeEpochFile(bytes, chainId);
        if (BigInt(receipts.length) !== count) throw new Error('Receipt count mismatch');
        const ordered = orderReceipts(receipts);
        const seen = new Set<string>();
        for (const receipt of ordered) {
          const { receiptId, acceptor } = receipt;
          if (!(await verifyReceiptSignature(chainId, receipt))) throw new Error(`Invalid signature for receipt ${receiptId}`);
          if (acceptors && !acceptors.has(acceptor)) throw new Error(`Acceptor ${acceptor} is outside the supplied allowlist`);
          if (seen.has(receiptId)) throw new Error(`Duplicate receiptId ${receiptId} in this epoch`);
          const previousEpoch = receiptEpochs.get(receiptId);
          if (previousEpoch) throw new Error(`Duplicate receiptId ${receiptId} across epochs (first Batch ${previousEpoch})`);
          seen.add(receiptId);
        }
        if (buildMerkle(ordered.map(receiptLeaf)).root !== root) throw new Error('Merkle root mismatch');

        epochs.set(dataHash, batch);
        report.uniqueEpochs++;
        report.receipts += receipts.length;
        for (const receipt of receipts) {
          receiptEpochs.set(receipt.receiptId, row.uid);
          const history = countsByCertificate.get(receipt.certificateUid) ?? new Map<bigint, Counts>();
          const counts = history.get(epochEnd) ?? emptyCounts();
          counts[countFields[receipt.kind - 1]]++;
          history.set(epochEnd, counts);
          countsByCertificate.set(receipt.certificateUid, history);
        }
      } catch (error) {
        reasons.push(`Receipt Batch ${row.uid}: ${describe(error)}`);
      }
    }

    const epochEnds = new Set([...epochs.values()].map(({ epochEnd }) => epochEnd));
    const latestCheckpoint = [...certificates.values()].reduce((latest, row) => {
      const { upToEpoch } = decodeCertificateStats(row.data);
      return upToEpoch > latest ? upToEpoch : latest;
    }, 0n);

    async function masterOf(uid: string) {
      const agent = await lookup(uid);
      if (agent?.schema.toLowerCase() !== schemaUids.agent) return undefined;
      const master = await lookup(agent.refUID);
      if (master?.schema.toLowerCase() !== schemaUids.master
        || master.attester.toLowerCase() !== agent.attester.toLowerCase()) return undefined;
      return master.uid.toLowerCase();
    }

    const selected = certificateUid?.toLowerCase();
    const selectedMaster = selected ? await masterOf(selected) : undefined;
    if (selected && !certificates.has(selected)) reasons.push(`No Certificate Stats for ${selected}`);
    if (!selected && !certificates.size) reasons.push('No Certificate Stats attestations found');

    const totalsByMaster = new Map<string, Counts>();
    const certificateUids = [...new Set([...certificates.keys(), ...countsByCertificate.keys()])];
    for (let offset = 0; offset < certificateUids.length; offset += 20) {
      const ids = certificateUids.slice(offset, offset + 20);
      const masters = await Promise.all(ids.map(masterOf));
      for (const [i, uid] of ids.entries()) {
        const master = masters[i];
        if (selected && uid !== selected && (!selectedMaster || master !== selectedMaster)) continue;
        const row = certificates.get(uid);
        const history = countsByCertificate.get(uid);
        if (!master) {
          if (row) reasons.push(`Certificate Stats ${row.uid}: invalid Agent/Master Certificate link`);
          continue;
        }
        if (!row) {
          if (history && [...history.keys()].some((end) => end <= latestCheckpoint)) {
            reasons.push(`Missing Certificate Stats for ${uid} through published checkpoint ${latestCheckpoint}`);
          }
          continue;
        }
        if (ambiguous.has(row.uid)) reasons.push(`Certificate Stats for ${uid}: conflicting publications at the latest timestamp`);
        const published = decodeCertificateStats(row.data);
        if (!epochEnds.has(published.upToEpoch)) {
          reasons.push(`Certificate Stats ${row.uid}: upToEpoch ${published.upToEpoch} is not a verified epoch end`);
        }
        const actual = emptyCounts();
        let firstOmittedEpoch: bigint | undefined;
        for (const [end, counts] of history ?? []) {
          if (end <= published.upToEpoch) {
            for (const field of countFields) actual[field] += counts[field];
          } else if (end <= latestCheckpoint && (firstOmittedEpoch === undefined || end < firstOmittedEpoch)) {
            firstOmittedEpoch = end;
          }
        }
        if (firstOmittedEpoch !== undefined) {
          reasons.push(`Stale Certificate Stats ${row.uid} for ${uid}: upToEpoch ${published.upToEpoch} omits receipts from epoch ending ${firstOmittedEpoch} through checkpoint ${latestCheckpoint}`);
        }
        reasons.push(...compareCounts(actual, published).map((reason) => `Certificate Stats ${row.uid}: ${reason}`));
        report.certificatesChecked++;
        const total = totalsByMaster.get(master) ?? emptyCounts();
        for (const field of countFields) total[field] += actual[field];
        totalsByMaster.set(master, total);
      }
    }

    for (const uid of new Set([...issuers.keys(), ...totalsByMaster.keys()])) {
      if (selected && uid !== selectedMaster) continue;
      const row = issuers.get(uid);
      if (!row) {
        reasons.push(`Missing Issuer Stats for ${uid}`);
        continue;
      }
      if (ambiguous.has(row.uid)) reasons.push(`Issuer Stats for ${uid}: conflicting publications at the latest timestamp`);
      if ((await lookup(uid))?.schema.toLowerCase() !== schemaUids.master) {
        reasons.push(`Issuer Stats ${row.uid}: invalid Master Certificate reference`);
      }
      const actual = totalsByMaster.get(uid) ?? emptyCounts();
      reasons.push(...compareCounts(actual, decodeIssuerStats(row.data)).map((reason) => `Issuer Stats ${row.uid}: ${reason}`));
      report.issuersChecked++;
    }
  } catch (error) {
    reasons.push(describe(error));
  }
  return { status: reasons.length ? 'fail' : 'pass', ...report };
}
