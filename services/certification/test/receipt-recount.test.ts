import { ZeroAddress, toBeHex } from 'ethers';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { buildGasPlan, calculateDailyGasCost, receiptL1Fee, submitGasRequest } from '../scripts/gas-receipts.js';
import type { MultiAttestRequest } from '../src/eas.js';
import { recountReceipts } from '../src/receipt-recount.js';
import { buildEpoch, encodeEpochFile, epochDataHash, receiptId, signReceipt, slotOf, type ReceiptKind } from '../src/receipts.js';
import { decodeCertificateStats, decodeIssuerStats, encodeCertificateStats, encodeIssuerStats, encodeReceiptBatch } from '../src/schemas.js';
import { FakeChain, ZERO_BYTES32 } from './fake-chain.js';

const chainId = 8453;
const uid = (n: number) => toBeHex(n, 32) as Hex;
const attester = '0x1000000000000000000000000000000000000000';
const signer = privateKeyToAccount(uid(42));
const acceptor = signer.address.toLowerCase() as Hex;
const uids = { receiptBatch: uid(1), certificateStats: uid(2), issuerStats: uid(3), agent: uid(4), master: uid(5) };

type Problem = 'tampered' | 'hash' | 'signature' | 'stats' | 'duplicate-batch' | 'duplicate-receipt'
  | 'root' | 'stale-stats' | 'foreign-attester';

async function fixture(problem?: Problem) {
  const chain = new FakeChain(attester);
  const files = new Map<string, Uint8Array>();
  function put(schema: string, refUID: string, data: string, time: bigint) {
    const row = chain.put({ schema, refUID, data, expirationTime: 0n, recipient: ZeroAddress }, attester);
    chain.store.get(row.uid)!.time = time;
    return row.uid as Hex;
  }
  const master = put(uids.master, ZERO_BYTES32, '0x', 50n);
  const certificate = put(uids.agent, master, '0x', 60n);
  const otherCertificate = put(uids.agent, master, '0x', 61n);
  function receipt(kind: ReceiptKind, requestHash: Hex, certificateUid = certificate) {
    return signReceipt(signer, chainId, {
      certificateUid, acceptor, kind, requestHash, jobIdHash: uid(30), agentSigHash: uid(31),
      receiptId: receiptId(chainId, acceptor, requestHash, slotOf(kind)), timestamp: 95,
    });
  }
  const first = await receipt(1, uid(32));
  const other = await receipt(1, uid(33), otherCertificate);
  const completed = await receipt(2, uid(32));
  const laterReceipts = [completed];
  if (problem === 'duplicate-receipt') laterReceipts.push(first);
  if (problem === 'stale-stats') laterReceipts.push(await receipt(2, uid(33), otherCertificate));
  const epochs = [buildEpoch([first, other]), buildEpoch(laterReceipts)];
  for (const [i, epoch] of epochs.entries()) {
    const epochStart = BigInt(100 + i * 100);
    const epochEnd = epochStart + 100n;
    const dataUri = `https://files.test/${i}`;
    let bytes = epoch.file;
    if (i === 0 && (problem === 'tampered' || problem === 'signature')) {
      bytes = encodeEpochFile(epoch.ordered.map((r) => r.receiptId === first.receiptId
        ? { ...r, ...(problem === 'tampered' ? { jobIdHash: uid(44) } : { acceptorSig: completed.acceptorSig }) }
        : r));
    }
    files.set(dataUri, bytes);
    const batch = encodeReceiptBatch({
      epochStart, epochEnd, dataUri,
      root: problem === 'root' && i === 0 ? uid(46) : epoch.root,
      dataHash: problem === 'hash' && i === 0 ? uid(45) : problem === 'signature' ? epochDataHash(bytes) : epoch.dataHash,
      count: BigInt(epoch.count),
    });
    const batchUid = put(uids.receiptBatch, ZERO_BYTES32, batch, epochEnd);
    if (i === 0 && problem === 'foreign-attester') chain.store.get(batchUid)!.attester = signer.address;
    if (i === 0 && problem === 'duplicate-batch') put(uids.receiptBatch, ZERO_BYTES32, batch, epochEnd + 1n);
  }
  const counts = { presented: 1n, completed: 0n, failed: 0n };
  put(uids.certificateStats, certificate, encodeCertificateStats({ ...counts, upToEpoch: 200n }), 210n);
  put(uids.certificateStats, otherCertificate, encodeCertificateStats({ ...counts, upToEpoch: 200n }), 210n);
  put(uids.certificateStats, certificate, encodeCertificateStats({
    ...counts, presented: problem === 'stats' ? 5n : 1n, completed: 1n, upToEpoch: 300n,
  }), 310n);
  put(uids.issuerStats, master, encodeIssuerStats({ issued: 999n, presented: 2n, completed: 1n, failed: 0n }), 310n);

  let readFiles = 0;
  const indexerUrl = 'https://index.test/graphql';
  const fetchFn: typeof fetch = async (input, init) => {
    if (String(input) === indexerUrl) {
      const { variables } = JSON.parse(String(init?.body));
      const ids: string[] = variables.w.schemaId.in;
      expect(variables.w.attester.equals.toLowerCase()).toBe(attester);
      const rows = [...chain.store.values()].filter((row) => ids.includes(row.schema))
        .slice(variables.skip, variables.skip + 50)
        .map((row) => ({ id: row.uid, time: Number(row.time) }));
      return Response.json({ data: { attestations: rows } });
    }
    readFiles++;
    const file = files.get(String(input));
    return file ? new Response(Uint8Array.from(file)) : new Response(null, { status: 404 });
  };

  return {
    certificate, run: (certificateUid?: string) => recountReceipts({
      chainId, chain, attester, schemaUids: uids, indexerUrl, certificateUid, fetchFn, acceptors: new Set([acceptor]),
    }),
    readFiles: () => readFiles,
  };
}

describe('public receipts recount', () => {
  it('verifies two epochs, latest Stats and the issuer sum across distinct checkpoints', async () => {
    const scenario = await fixture();
    const report = await scenario.run();
    expect(report).toMatchObject({ status: 'pass', uniqueEpochs: 2, receipts: 3, certificatesChecked: 2, issuersChecked: 1 });
    expect(report.reasons).toEqual([]);
    expect(scenario.readFiles()).toBe(2);
  });

  it('includes the selected certificate’s issuer peers in the issuer sum', async () => {
    const scenario = await fixture();
    expect(await scenario.run(scenario.certificate)).toMatchObject({ status: 'pass', certificatesChecked: 2, issuersChecked: 1 });
  });

  it.each([
    ['tampered', 'dataHash mismatch'], ['hash', 'dataHash mismatch'], ['signature', 'Invalid signature'],
    ['root', 'Merkle root mismatch'], ['stats', 'presented: recounted 1, published 5'], ['duplicate-receipt', 'across epochs'],
  ] as const)('rejects %s with a reason', async (problem, reason) => {
    const scenario = await fixture(problem);
    const report = await scenario.run();
    expect(report.status).toBe('fail');
    expect(report.reasons.join('\n')).toContain(reason);
  });

  it('checks a repeated Batch file and only counts its receipts once', async () => {
    const scenario = await fixture('duplicate-batch');
    expect(await scenario.run()).toMatchObject({ status: 'pass', uniqueEpochs: 2, duplicateBatches: 1, receipts: 3 });
    expect(scenario.readFiles()).toBe(3);
  });

  it('rejects stale Certificate Stats even when their totals still agree with Issuer Stats', async () => {
    const scenario = await fixture('stale-stats');
    const report = await scenario.run();
    expect(report.status).toBe('fail');
    expect(report.reasons).toEqual([
      expect.stringMatching(/Stale Certificate Stats .*upToEpoch 200 omits receipts from epoch ending 300 through checkpoint 300/),
    ]);
  });

  it('rejects an indexed batch whose attester differs on chain', async () => {
    const scenario = await fixture('foreign-attester');
    expect(await scenario.run()).toMatchObject({
      status: 'fail', reasons: [expect.stringMatching(/Indexed attestation .* does not match EAS/)],
    });
    expect(scenario.readFiles()).toBe(0);
  });
});

class ReferenceCheckingChain extends FakeChain {
  override async multiAttest(requests: MultiAttestRequest[]) {
    for (const { items } of requests) {
      for (const { refUID } of items) {
        if (refUID !== ZERO_BYTES32 && !(await this.getAttestation(refUID))) throw new Error('NotFound');
      }
    }
    return super.multiAttest(requests);
  }
}

describe('receipt gas benchmark', () => {
  it('projects 24 hourly batches and rounded-up chunks of 200 Stats rows', () => {
    const noL1 = { batch: { gas: 100_000n, l1FeeWei: 0n }, stats: { gas: 1_000_000n, l1FeeWei: 0n } };
    const projection = calculateDailyGasCost(noL1.batch, noL1.stats, 201, 0.01, 3000);
    expect(projection).toMatchObject({
      batchTransactionsPerDay: 24, statsChunksPerDay: 2, gasPerDay: '4400000', l1FeeWeiPerDay: '0', withinBudget: true,
    });
    expect(projection.costUsd).toBeCloseTo(0.132);
    expect(calculateDailyGasCost(noL1.batch, noL1.stats, 201, 1, 3000).withinBudget).toBe(false);
  });

  it('adds the L1 data fee to execution cost and applies the $2 budget to the sum', () => {
    // Execution: 4 400 000 gas × 0.01 gwei × $3000 = $0.132.
    // L1: (10 µETH × 24 + 100 µETH × 2 chunks) = 440 µETH × $3000 = $1.32 → total $1.452, within budget.
    const batch = { gas: 100_000n, l1FeeWei: 10n ** 13n };
    const stats = { gas: 1_000_000n, l1FeeWei: 10n ** 14n };
    const within = calculateDailyGasCost(batch, stats, 201, 0.01, 3000);
    expect(within).toMatchObject({ l1FeeWeiPerDay: (44n * 10n ** 13n).toString(), withinBudget: true });
    expect(within.executionCostUsd).toBeCloseTo(0.132);
    expect(within.l1DataCostUsd).toBeCloseTo(1.32);
    expect(within.costUsd).toBeCloseTo(1.452);
    // Execution alone stays at $0.132, but a doubled L1 fee pushes the total to $2.772: over budget.
    const over = calculateDailyGasCost({ ...batch, l1FeeWei: 2n * 10n ** 13n }, { ...stats, l1FeeWei: 2n * 10n ** 14n }, 201, 0.01, 3000);
    expect(over.executionCostUsd).toBeCloseTo(0.132);
    expect(over.costUsd).toBeCloseTo(2.772);
    expect(over.withinBudget).toBe(false);
    expect(() => calculateDailyGasCost({ ...batch, l1FeeWei: -1n }, stats, 201, 0.01, 3000)).toThrow(/L1 data fee/);
  });

  it('reads l1Fee from the raw OP Stack receipt and fails without it', () => {
    expect(receiptL1Fee({ l1Fee: '0x2386f26fc10000' }, '0xabc')).toBe(10n ** 16n);
    expect(() => receiptL1Fee({}, '0xabc')).toThrow(/l1Fee\) unavailable for 0xabc/);
    expect(() => receiptL1Fee(null, '0xabc')).toThrow(/l1Fee/);
  });

  it('builds the Batch and one multiAttest per size with production-shaped EAS requests', async () => {
    const chain = new ReferenceCheckingChain(attester);
    const sizes = [1, 10, 50, 100, 200];
    const plan = buildGasPlan(uids, sizes, 7200n, 'https://files.test/synthetic.jsonl.gz');
    const unknownRefs = Array.from({ length: 200 }, (_, i) => uid(i + 100));
    await expect(submitGasRequest(chain, plan.stats(unknownRefs)[0])).rejects.toThrow('NotFound');
    expect(chain.txCount).toBe(0);

    const refs: string[] = [];
    for (const request of plan.setup) {
      const result = await submitGasRequest(chain, request);
      if (!('uids' in result)) throw new Error('Setup must return reference UIDs');
      refs.push(...result.uids);
    }
    expect(new Set(refs).size).toBe(200);
    expect(await submitGasRequest(chain, plan.batch)).toHaveProperty('uid');
    for (const request of plan.stats(refs)) {
      expect(request.kind).toBe('multiAttest');
      if (request.kind !== 'multiAttest') throw new Error('Expected a Stats transaction');
      expect(await submitGasRequest(chain, request)).toHaveProperty('uids.length', request.k);
      expect(decodeCertificateStats(request.groups[0].items[0].data).upToEpoch).toBe(7200n);
      if (request.k > 1) expect(decodeIssuerStats(request.groups[1].items[0].data).issued).toBe(BigInt(request.k - 1));
    }
    expect(chain.txCount).toBe(plan.setup.length + 1 + sizes.length);
  });
});

function runCli(script: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, ['--import', 'tsx', `scripts/${script}.ts`, ...args], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { PATH: process.env.PATH, DOTENV_CONFIG_PATH: '/dev/null', ...env },
    encoding: 'utf8', timeout: 5000,
  });
}

describe('receipt script CLI exit codes', () => {
  it('exits 1 when the verification input fails validation', () => {
    const result = runCli('verify-receipts', ['--certificate-uid', 'invalid']);
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout)).toEqual({ status: 'fail', reasons: ['Expected a bytes32 --certificate-uid'] });
  });

  it('exits 1 without --mainnet before reading the key or opening an RPC', () => {
    // A malformed key and an unreachable RPC: neither is touched, the flag check comes first.
    const result = runCli('gas-receipts', ['--gas-price-gwei', '0.01', '--eth-usd', '3000', '--out', 'unused.json'], {
      GAS_BENCH_PRIVATE_KEY: 'not-a-key', RPC_URL: 'http://127.0.0.1:9',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('pass --mainnet to confirm');
    expect(result.stderr).not.toContain('GAS_BENCH_PRIVATE_KEY');
    expect(result.stderr).not.toContain('WARNING');
  });

  it('exits 1 when the benchmark key belongs to the Licensr attester, after the real-ETH warning', () => {
    const result = runCli('gas-receipts', ['--mainnet', '--gas-price-gwei', '0.01', '--eth-usd', '3000', '--out', 'unused.json'], {
      LICENSR_ATTESTER: signer.address.toLowerCase(), GAS_BENCH_PRIVATE_KEY: uid(42),
      SCHEMA_UID_RECEIPT_BATCH: uids.receiptBatch,
      SCHEMA_UID_CERTIFICATE_STATS: uids.certificateStats,
      SCHEMA_UID_ISSUER_STATS: uids.issuerStats,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('WARNING: gas-receipts sends real transactions to Base mainnet (chain 8453)');
    expect(result.stderr).toContain('GAS_BENCH_PRIVATE_KEY must use a different address from LICENSR_ATTESTER');
  });
});
