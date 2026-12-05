import { getAddress, isHexString, JsonRpcProvider, Wallet, ZeroAddress, id } from 'ethers';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { BASE_SEPOLIA, baseNetwork, loadBuilderCode, requireEnv, requirePrivateKey } from '../src/config.js';
import { createEasChain, type AttestParams, type Chain, type MultiAttestRequest } from '../src/eas.js';
import { encodeCertificateStats, encodeIssuerStats, encodeReceiptBatch } from '../src/schemas.js';
import { ZERO_BYTES32 } from '../src/sdk.js';

const MAX_STATS_SIZE = 200;
const DEFAULT_K = [1, 10, 50, 100, MAX_STATS_SIZE];
const RECEIPTS_PER_DAY = 200_000;
const DEFAULT_RECEIPTS_PER_CERTIFICATE = 10;
const REFERENCE_SETUP_CHUNK_SIZE = 20;

function positive(name: string, value: number, integer = false) {
  if (!Number.isFinite(value) || value <= 0 || (integer && !Number.isSafeInteger(value))) {
    throw new Error(`${name} must be a positive ${integer ? 'safe integer' : 'number'}`);
  }
  return value;
}

export function calculateDailyGasCost(batchGas: bigint, statsGasPerChunk: bigint, kDay: number, gasPriceGwei: number, ethUsd: number) {
  positive('kDay', kDay, true);
  positive('gasPriceGwei', gasPriceGwei);
  positive('ethUsd', ethUsd);
  const statsChunksPerDay = Math.ceil(kDay / MAX_STATS_SIZE);
  const gasPerDay = batchGas * 24n + statsGasPerChunk * BigInt(statsChunksPerDay);
  const costUsd = Number(gasPerDay) * gasPriceGwei * 1e-9 * ethUsd;
  if (!Number.isFinite(costUsd)) throw new Error('Projected cost is outside the supported range');
  return { batchTransactionsPerDay: 24, statsChunksPerDay, gasPerDay: gasPerDay.toString(), costUsd, withinBudget: costUsd <= 2 };
}

type GasSchemas = Record<'receiptBatch' | 'certificateStats' | 'issuerStats', string>;
type GasRequest = { kind: 'Receipt Batch'; params: AttestParams }
  | { kind: 'reference setup' | 'multiAttest'; k: number; groups: MultiAttestRequest[] };

export function buildGasPlan(uids: GasSchemas, sizes: readonly number[], epochEnd: bigint, dataUri: string) {
  if (!sizes.length) throw new Error('Specify at least one K');
  for (const k of sizes) {
    positive('K', k, true);
    if (k > MAX_STATS_SIZE) throw new Error(`K must be at most ${MAX_STATS_SIZE}`);
  }
  const referenceCount = Math.max(...sizes);
  const attestation = (schema: string, refUID: string, data: string): AttestParams =>
    ({ schema, refUID, data, recipient: ZeroAddress, expirationTime: 0n });
  const batchParams = (label: string) =>
    attestation(uids.receiptBatch, ZERO_BYTES32, encodeReceiptBatch({
      root: id(`LICENSR synthetic benchmark root ${label}`), dataHash: id(`LICENSR synthetic benchmark file ${label}`),
      epochStart: epochEnd - 3600n, epochEnd, count: 8000n, dataUri,
    }));
  const batch: GasRequest = { kind: 'Receipt Batch', params: batchParams('measured batch') };
  // EAS checks existence for each nonzero refUID. Compact setup transactions keep
  // fixture creation independent of the block limit being measured by the benchmark.
  const setup: GasRequest[] = [];
  for (let offset = 0; offset < referenceCount; offset += REFERENCE_SETUP_CHUNK_SIZE) {
    const k = Math.min(referenceCount - offset, REFERENCE_SETUP_CHUNK_SIZE);
    setup.push({
      kind: 'reference setup', k,
      groups: [{
        schema: uids.receiptBatch,
        items: Array.from({ length: k }, (_, i) => batchParams(`reference ${offset + i}`)),
      }],
    });
  }

  function stats(refUids: readonly string[]): GasRequest[] {
    if (refUids.length !== referenceCount || refUids.includes(ZERO_BYTES32) || new Set(refUids).size !== referenceCount) {
      throw new Error(`Expected ${referenceCount} distinct EAS reference UIDs`);
    }
    const counters = { presented: 8000n, completed: 7200n, failed: 800n };
    const certificateData = encodeCertificateStats({ ...counters, upToEpoch: epochEnd });
    return sizes.map((k) => {
      // K includes one issuer row whenever the transaction contains both schemas.
      const certificateCount = k === 1 ? 1 : k - 1;
      const groups = [{
        schema: uids.certificateStats,
        items: refUids.slice(0, certificateCount).map((refUid) =>
          attestation(uids.certificateStats, refUid, certificateData)),
      }];
      if (k > 1) {
        const issuerData = encodeIssuerStats({
          issued: BigInt(certificateCount),
          presented: counters.presented * BigInt(certificateCount),
          completed: counters.completed * BigInt(certificateCount),
          failed: counters.failed * BigInt(certificateCount),
        });
        groups.push({
          schema: uids.issuerStats,
          items: [attestation(uids.issuerStats, refUids[referenceCount - 1], issuerData)],
        });
      }
      return { kind: 'multiAttest', k, groups };
    });
  }
  return { batch, setup, stats };
}

export function submitGasRequest(chain: Pick<Chain, 'attest' | 'multiAttest'>, request: GasRequest) {
  return request.kind === 'Receipt Batch' ? chain.attest(request.params) : chain.multiAttest(request.groups);
}

function schemaUid(name: string) {
  const uid = requireEnv(name).trim().toLowerCase();
  if (!isHexString(uid, 32) || uid === ZERO_BYTES32) throw new Error(`${name} must be a nonzero bytes32 UID`);
  return uid;
}

async function main() {
  await import('dotenv/config');
  const { values } = parseArgs({
    options: {
      k: { type: 'string' },
      'k-day': { type: 'string' },
      'receipts-per-certificate': { type: 'string' },
      'gas-price-gwei': { type: 'string' },
      'eth-usd': { type: 'string' },
      'data-uri': { type: 'string' },
      out: { type: 'string' },
    },
  });
  const network = baseNetwork();
  if (network.chainId !== BASE_SEPOLIA.chainId) throw new Error('gas-receipts requires CHAIN_ID=84532 (Base Sepolia)');
  const output = values.out?.trim();
  if (!output) throw new Error('Provide an evidence path with --out');
  const sizes = values.k === undefined ? DEFAULT_K : [...new Set(values.k.split(',').map(Number))].sort((a, b) => a - b);
  const average = positive('--receipts-per-certificate', Number(values['receipts-per-certificate'] ?? DEFAULT_RECEIPTS_PER_CERTIFICATE));
  const kDay = positive('--k-day', Number(values['k-day'] ?? Math.ceil(RECEIPTS_PER_DAY / average)), true);
  const gasPriceGwei = positive('--gas-price-gwei', Number(values['gas-price-gwei']));
  const ethUsd = positive('--eth-usd', Number(values['eth-usd']));
  const dataUri = new URL(values['data-uri'] ?? 'https://example.invalid/licensr/benchmark/receipts/epoch-2026-12-06T120000Z.jsonl.gz').href;
  const uids = {
    receiptBatch: schemaUid('SCHEMA_UID_RECEIPT_BATCH'),
    certificateStats: schemaUid('SCHEMA_UID_CERTIFICATE_STATS'),
    issuerStats: schemaUid('SCHEMA_UID_ISSUER_STATS'),
  };
  const plan = buildGasPlan(uids, sizes, BigInt(Math.floor(Date.now() / 3_600_000) * 3600), dataUri);
  const rpcUrl = process.env.RPC_URL || network.rpcUrl;
  const easAddress = process.env.EAS_ADDRESS || network.easAddress;
  const privateKey = requirePrivateKey('GAS_BENCH_PRIVATE_KEY');
  const attester = new Wallet(privateKey).address;
  const licensrAttester = process.env.LICENSR_ATTESTER?.trim();
  if (licensrAttester && getAddress(licensrAttester.toLowerCase()) === attester) {
    throw new Error('GAS_BENCH_PRIVATE_KEY must use a different address from LICENSR_ATTESTER');
  }
  const builderCode = loadBuilderCode();
  const provider = new JsonRpcProvider(rpcUrl, Number(network.chainId));
  type Measurement = { kind: GasRequest['kind']; k?: number; txHash: string; gasUsed: string };
  const measurements: Measurement[] = [];
  const errors: { k?: number; txHash?: string; reason: string }[] = [];
  let projection: Record<string, unknown> | undefined;
  const timestamp = new Date().toISOString();
  const saveEvidence = (flag = 'w') => writeFile(output, JSON.stringify({
    timestamp, chainId: Number(network.chainId), attester, easAddress, schemaUids: uids, builderCode, dataUri,
    requestedK: sizes, measurements, errors, projection,
    referenceSetupGasUsed: measurements.reduce((total, entry) =>
      entry.kind === 'reference setup' ? total + BigInt(entry.gasUsed) : total, 0n).toString(),
    assumptions: {
      receiptsPerDay: RECEIPTS_PER_DAY, receiptsPerCertificate: average, kDay, kDayOverridden: values['k-day'] !== undefined,
      gasPriceGwei, ethUsd, costScope: 'Execution gas at supplied Base mainnet prices. L1 data and operator fees are excluded.',
      fixture: 'Synthetic benchmark attestations with a placeholder epoch commitment. Use a separate Sepolia benchmark attester.',
      setup: 'Receipt Batch attestations provide distinct reference targets. Setup transactions are excluded from the daily projection.',
      k: 'Total Stats rows per transaction, including one issuer row for K > 1. K_day models Stats rows and may be overridden for issuer overhead.',
    },
  }, null, 2) + '\n', { flag });

  // Ensure evidence is writable before submitting any transaction.
  await saveEvidence('wx');
  try {
    if ((await provider.getNetwork()).chainId !== BASE_SEPOLIA.chainId) throw new Error('RPC must point to Base Sepolia');
    const chain = createEasChain({ rpcUrl, easAddress, privateKey, chainId: network.chainId, builderCode });
    async function measure(request: GasRequest) {
      const k = request.kind === 'Receipt Batch' ? undefined : request.k;
      let txHash: string | undefined;
      let result: Awaited<ReturnType<typeof submitGasRequest>> | undefined;
      try {
        result = await submitGasRequest(chain, request);
        txHash = result.txHash;
        const receipt = await provider.getTransactionReceipt(txHash);
        if (receipt?.status !== 1) throw new Error(`Successful receipt unavailable for ${txHash}`);
        const measurement = { kind: request.kind, k, txHash, gasUsed: receipt.gasUsed.toString() };
        measurements.push(measurement);
        console.log(JSON.stringify(measurement));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        // Only continue after an explicit limit error at estimation time, before a broadcast.
        errors.push({ k, txHash, reason });
        if (txHash || request.kind !== 'multiAttest'
          || !/estimateGas/i.test(reason) || !/block gas limit|transaction gas limit|gas cap/i.test(reason)) throw error;
      }
      await saveEvidence();
      return result;
    }
    const refs: string[] = [];
    for (const request of plan.setup) {
      const result = await measure(request);
      if (!result || !('uids' in result)) throw new Error('Reference setup did not return EAS UIDs');
      refs.push(...result.uids);
    }
    await measure(plan.batch);
    for (const request of plan.stats(refs)) await measure(request);
    const batch = measurements.find(({ kind }) => kind === 'Receipt Batch');
    const stats = measurements.filter(({ kind }) => kind === 'multiAttest').at(-1);
    if (!batch || !stats?.k) throw new Error('A successful Batch and multiAttest gas measurement are required');
    const transactionsPerChunk = Math.ceil(MAX_STATS_SIZE / stats.k);
    const statsGasPerChunk = BigInt(stats.gasUsed) * BigInt(transactionsPerChunk);
    projection = {
      measuredStatsSize: stats.k, transactionsPerChunk, statsGasPerChunk: statsGasPerChunk.toString(),
      sizing: transactionsPerChunk === 1 ? 'Measured 200-row chunk' : 'Split model: price every sub-batch at the largest successful measured size',
      ...calculateDailyGasCost(BigInt(batch.gasUsed), statsGasPerChunk, kDay, gasPriceGwei, ethUsd),
    };
    console.log(JSON.stringify(projection, null, 2));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (errors.at(-1)?.reason !== reason) errors.push({ reason });
    throw error;
  } finally {
    provider.destroy();
    await saveEvidence();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
