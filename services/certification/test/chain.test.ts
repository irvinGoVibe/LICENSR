// STORY-0010 chain layer: multiAttest, new schemas, Base mainnet config. No network:
// ethers' HTTP transport is replaced by an in-memory JSON-RPC node that records the signed raw transactions.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FetchRequest, Interface, JsonRpcProvider, Transaction, Wallet, ZeroAddress, ZeroHash, getAddress, id, keccak256,
  toBeHex, toQuantity, toUtf8Bytes, toUtf8String, AbiCoder, TypedDataEncoder,
} from 'ethers';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { encodeAbiParameters, encodeFunctionData, toFunctionSelector, type Hex } from 'viem';
import { EAS, SchemaRegistry } from '../src/sdk.js';
import { BASE, loadConfig, loadReadOnlyConfig, requirePrivateKey } from '../src/config.js';
import { ChainError, createEasChain, type AttestParams } from '../src/eas.js';
import { IDENTITY_REGISTRY, REPUTATION_ABI, REPUTATION_REGISTRY, createAgentRegistry } from '../src/erc8004.js';
import {
  SCHEMAS, decodeCertificateStats, decodeIssuerStats, decodeReceiptBatch,
  encodeCertificateStats, encodeIssuerStats, encodeReceiptBatch,
} from '../src/schemas.js';
import { createEnsNames, ensKeys, resolverAbi } from '../src/ens.js';
import { registerSchemas, schemaUid } from '../scripts/register-schemas.js';
import { issuerSigner } from '../scripts/common.js';
import { EAS_ADDRESS, FakeChain } from './fake-chain.js';

/** bytes32 hex from a 1- or 2-character pattern. */
const h = (c: string) => '0x' + c.repeat(64 / c.length);

describe('[spec:STORY-0010/daily-stats] schemas', () => {
  it('keeps the UIDs of the registered schemas (eas-schemas.md) and adds three revocable ones', () => {
    const uid = (s: string) => SchemaRegistry.getSchemaUID(s, ZeroAddress, true);
    expect(uid(SCHEMAS.accreditation)).toBe('0x4f4a158eb0d0042df2a9b83abfc5a2601df9b7ec717f6e5d0e15ed73d1618388');
    expect(uid(SCHEMAS.master)).toBe('0xe0eebbfac7ed6842364baab3321401b4c22c0b207f23192a56690c08a8a969a5');
    expect(uid(SCHEMAS.agent)).toBe('0x27716f1b316ff6415050a4012a3002f18794163f5776643ad2c35836b7671b83');
    expect(uid(SCHEMAS.receiptBatch)).toBe('0x4291f33a31b4ab253ac42262f1c479d5def8e6f5de9d624a7f035f55e2c76bfe');
    expect(uid(SCHEMAS.certificateStats)).toBe('0xde3ca3f209352e3f04c9356490ec28815df28abe86d037c4026cb53ccd6cc682');
    expect(uid(SCHEMAS.issuerStats)).toBe('0x31720d4d02cf6cbc40adcdb02dcb1c92679a0ec46b99766b0d5e845b0ddaad97');
  });

  it('encodes and decodes Receipt Batch, Certificate Stats and Issuer Stats', () => {
    const batch = { root: h('ab'), epochStart: 1_765_000_000n, epochEnd: 1_765_003_600n, count: 4_294_967_295n, dataHash: h('cd'), dataUri: 'https://blob.example/epoch-2025-12-06T10.jsonl.gz' };
    expect(decodeReceiptBatch(encodeReceiptBatch(batch))).toEqual(batch);
    const certificate = { presented: 10n, completed: 7n, failed: 2n, upToEpoch: 1_765_003_600n };
    expect(decodeCertificateStats(encodeCertificateStats(certificate))).toEqual(certificate);
    const issuer = { issued: 3n, presented: 30n, completed: 21n, failed: 6n };
    expect(decodeIssuerStats(encodeIssuerStats(issuer))).toEqual(issuer);
    expect(() => encodeReceiptBatch({ ...batch, count: 1n << 32n })).toThrow();
  });
});

describe('config', () => {
  const key = Wallet.createRandom().privateKey;
  const env = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
    LICENSR_PRIVATE_KEY: key, ADMIN_TOKEN: 't',
    SCHEMA_UID_ACCREDITATION: h('A'), SCHEMA_UID_MASTER: h('B'), SCHEMA_UID_AGENT: h('C'), ...extra,
  });

  it('defaults to Base mainnet without receipt schemas or acceptors', () => {
    const c = loadConfig(env());
    expect(BASE).toEqual({
      chainId: 8453n, rpcUrl: 'https://mainnet.base.org',
      easAddress: '0x4200000000000000000000000000000000000021', schemaRegistryAddress: '0x4200000000000000000000000000000000000020',
    });
    expect(c).toMatchObject({ rpcUrl: BASE.rpcUrl, easAddress: BASE.easAddress, receiptAcceptors: [], receiptEpochSeconds: 3600 });
    expect(c.schemaUids).toEqual({ accreditation: h('a'), master: h('b'), agent: h('c') });
    expect(loadConfig(env({ RPC_URL: 'https://rpc.example' })).rpcUrl).toBe('https://rpc.example');
  });

  it('reads the receipt schemas, acceptors and epoch length', () => {
    const acceptor = Wallet.createRandom().address;
    const c = loadConfig(env({
      SCHEMA_UID_RECEIPT_BATCH: h('D'), SCHEMA_UID_CERTIFICATE_STATS: h('E'), SCHEMA_UID_ISSUER_STATS: h('F'),
      RECEIPT_ACCEPTORS: ` ${acceptor}, ${acceptor.toLowerCase()},,`,
      RECEIPT_EPOCH_SECONDS: '600',
    }));
    expect(c.schemaUids).toMatchObject({ receiptBatch: h('d'), certificateStats: h('e'), issuerStats: h('f') });
    expect(c.receiptAcceptors).toEqual([acceptor.toLowerCase()]);
    expect(c.receiptEpochSeconds).toBe(600);
  });

  it('normalizes, deduplicates and validates internal receipt bindings in the write runtime', () => {
    const acceptor = Wallet.createRandom().address;
    const certificateUid = h('AB');
    const binding = `${acceptor}:${certificateUid}`;
    expect(loadConfig(env()).receiptInternalBindings).toEqual([]);
    expect(loadConfig(env({
      RECEIPT_ACCEPTORS: acceptor,
      RECEIPT_INTERNAL_BINDINGS: ` ${binding},${binding.toLowerCase()},`,
    })).receiptInternalBindings).toEqual([binding.toLowerCase()]);
    expect(() => loadConfig(env({ RECEIPT_INTERNAL_BINDINGS: binding }))).toThrow(/RECEIPT_INTERNAL_BINDINGS/);
    expect(() => loadConfig(env({
      RECEIPT_ACCEPTORS: acceptor, RECEIPT_INTERNAL_BINDINGS: `${acceptor}:0x1234`,
    }))).toThrow(/RECEIPT_INTERNAL_BINDINGS/);
    expect(loadReadOnlyConfig(env({ LICENSR_ATTESTER: acceptor, RECEIPT_INTERNAL_BINDINGS: binding })))
      .not.toHaveProperty('receiptInternalBindings');
  });

  it('rejects invalid values', () => {
    expect(() => loadConfig(env({ RECEIPT_ACCEPTORS: '0x1234' }))).toThrow(/RECEIPT_ACCEPTORS/);
    expect(() => loadConfig(env({ RECEIPT_EPOCH_SECONDS: '0' }))).toThrow(/RECEIPT_EPOCH_SECONDS/);
    expect(() => loadConfig(env({ RECEIPT_EPOCH_SECONDS: '1.5' }))).toThrow(/RECEIPT_EPOCH_SECONDS/);
    expect(() => loadConfig(env({ SCHEMA_UID_RECEIPT_BATCH: '0x12' }))).toThrow(/SCHEMA_UID_RECEIPT_BATCH/);
  });
});

// ---------------------------------------------------------------------------------------------
// In-memory JSON-RPC node behind ethers' HTTP transport.

interface RpcLog { address: string; topics: readonly string[]; data: string }

class RpcError extends Error {
  constructor(readonly code: number, message: string, readonly data?: string) {
    super(message);
  }
}

const HEAD = 1000;
const BLOCK_HASH = h('b1');

class FakeNode {
  chainId = 8453n;
  readonly methods: string[] = [];
  readonly sent: Transaction[] = [];
  private readonly receipts = new Map<string, unknown>();
  logs: (tx: Transaction) => RpcLog[] = () => [];
  call: (to: string, data: string) => string | null = () => null;
  code: (address: string) => string = () => '0x6080604052';

  handle(method: string, params: any[]): unknown {
    this.methods.push(method);
    switch (method) {
      case 'eth_chainId': return toQuantity(this.chainId);
      case 'eth_blockNumber': return toQuantity(HEAD);
      case 'eth_getTransactionCount': return '0x7';
      case 'eth_estimateGas': return toQuantity(200_000);
      case 'eth_gasPrice': case 'eth_maxPriorityFeePerGas': return toQuantity(1_000_000);
      case 'eth_getBlockByNumber': return {
        hash: BLOCK_HASH, parentHash: h('b0'), number: toQuantity(HEAD), timestamp: toQuantity(1_765_000_000),
        nonce: '0x0000000000000000', difficulty: '0x0', gasLimit: toQuantity(30_000_000), gasUsed: '0x0',
        miner: ZeroAddress, extraData: '0x', baseFeePerGas: toQuantity(1_000_000), transactions: [],
      };
      case 'eth_call': {
        const result = this.call(params[0].to, params[0].data);
        if (result === null) throw new RpcError(3, 'execution reverted', '0x');
        return result;
      }
      case 'eth_sendRawTransaction': {
        const tx = Transaction.from(params[0]);
        this.sent.push(tx);
        const blockNumber = toQuantity(HEAD - 5);
        this.receipts.set(tx.hash!, {
          transactionHash: tx.hash, transactionIndex: '0x0', blockHash: BLOCK_HASH, blockNumber,
          from: tx.from, to: tx.to, contractAddress: null, cumulativeGasUsed: '0x5208', gasUsed: '0x5208',
          effectiveGasPrice: toQuantity(1_000_000), logsBloom: '0x' + '00'.repeat(256), status: '0x1', type: '0x2',
          logs: this.logs(tx).map((log, i) => ({
            ...log, logIndex: toQuantity(i), transactionIndex: '0x0', transactionHash: tx.hash, blockHash: BLOCK_HASH, blockNumber, removed: false,
          })),
        });
        return tx.hash;
      }
      case 'eth_getTransactionReceipt': return this.receipts.get(params[0]) ?? null;
      case 'eth_getTransactionByHash': return null;
      case 'eth_getCode': return this.code(params[0]);
      default: throw new RpcError(-32601, `unsupported method ${method}`);
    }
  }
}

let node = new FakeNode();
const defaultGetUrl = FetchRequest.createGetUrlFunc();
FetchRequest.registerGetUrl(async (req) => {
  const body = JSON.parse(toUtf8String(req.body!));
  const answer = (p: { id: number; method: string; params: any[] }) => {
    try {
      return { jsonrpc: '2.0', id: p.id, result: node.handle(p.method, p.params) };
    } catch (e) {
      const error = e instanceof RpcError ? { code: e.code, message: e.message, data: e.data } : { code: -32603, message: String(e) };
      return { jsonrpc: '2.0', id: p.id, error };
    }
  };
  const result = Array.isArray(body) ? body.map(answer) : answer(body);
  return { statusCode: 200, statusMessage: 'OK', headers: { 'content-type': 'application/json' }, body: toUtf8Bytes(JSON.stringify(result)) };
});
afterAll(() => FetchRequest.registerGetUrl(defaultGetUrl));
beforeEach(() => {
  node = new FakeNode();
});

const RPC_URL = 'http://fake-node.invalid';
const licensr = Wallet.createRandom();
const easIface = new EAS(EAS_ADDRESS).contract.interface;

const params = (schema: string, i: number): AttestParams => ({
  schema, recipient: ZeroAddress, expirationTime: 0n, refUID: h(String(i)), data: AbiCoder.defaultAbiCoder().encode(['uint64'], [i]),
});
const easData = (p: AttestParams) => ({ recipient: p.recipient, expirationTime: p.expirationTime, revocable: true, refUID: p.refUID, data: p.data, value: 0n });

/** Attested events for every attestation in an attest / multiAttest calldata, UID = keccak(txHash, index). */
function attestedLogs(tx: Transaction): RpcLog[] {
  const call = easIface.parseTransaction({ data: tx.data })!;
  const items: { schema: string; recipient: string }[] = call.name === 'multiAttest'
    ? call.args[0].flatMap((r: any) => r.data.map((d: any) => ({ schema: r.schema, recipient: d.recipient })))
    : [{ schema: call.args[0].schema, recipient: call.args[0].data.recipient }];
  return items.map(({ schema, recipient }, i) => ({
    address: EAS_ADDRESS,
    ...easIface.encodeEventLog('Attested', [recipient, licensr.address, uidOf(tx.hash!, i), schema]),
  }));
}
const uidOf = (txHash: string, i: number) => keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'uint256'], [txHash, i]));

describe('Licensr EAS and ERC-8004 writes on Base mainnet', () => {
  const chain = () => createEasChain({ rpcUrl: RPC_URL, easAddress: EAS_ADDRESS, privateKey: licensr.privateKey });

  it('attest: the EAS SDK calldata is sent unchanged on chain 8453; UID from the Attested log', async () => {
    node.logs = attestedLogs;
    const p = params(h('5a'), 1);
    const result = await chain().attest(p);

    expect(node.sent).toHaveLength(1);
    const [tx] = node.sent;
    expect(tx.from).toBe(licensr.address);
    expect(tx.to).toBe(getAddress(EAS_ADDRESS));
    expect(tx.chainId).toBe(8453n);
    expect(tx.data).toBe(easIface.encodeFunctionData('attest', [{ schema: p.schema, data: easData(p) }]));
    expect(result).toEqual({ uid: uidOf(tx.hash!, 0), txHash: tx.hash });
  });

  it('[spec:STORY-0010/ac-daily-stats] multiAttest: one transaction, K + 1 attestations, UIDs in item order', async () => {
    node.logs = attestedLogs;
    const certificateStats = h('c5');
    const issuerStats = h('15');
    const requests = [
      { schema: certificateStats, items: [params(certificateStats, 1), params(certificateStats, 2), params(certificateStats, 3)] },
      { schema: issuerStats, items: [params(issuerStats, 4)] },
    ];
    const result = await chain().multiAttest(requests);

    expect(node.sent).toHaveLength(1);
    const [tx] = node.sent;
    expect(tx.data).toBe(easIface.encodeFunctionData('multiAttest', [
      requests.map(({ schema, items }) => ({ schema, data: items.map(easData) })),
    ]));
    expect(result).toEqual({ uids: [0, 1, 2, 3].map((i) => uidOf(tx.hash!, i)), txHash: tx.hash });
  });

  it('multiAttest rejects empty or mislabeled requests before any RPC call', async () => {
    const c = chain();
    await expect(c.multiAttest([])).rejects.toThrow(/at least one/);
    await expect(c.multiAttest([{ schema: h('c5'), items: [] }])).rejects.toThrow(/no items/);
    await expect(c.multiAttest([{ schema: h('c5'), items: [params(h('15'), 1)] }])).rejects.toThrow(/differs/);
    expect(node.methods).toEqual([]);
  });

  it('multiAttest fails when the receipt lacks some Attested events', async () => {
    node.logs = (tx) => attestedLogs(tx).slice(0, 1);
    const schema = h('c5');
    await expect(chain().multiAttest([{ schema, items: [params(schema, 1), params(schema, 2)] }]))
      .rejects.toThrow(/produced 1 EAS UIDs, expected 2/);
  });

  it('revoke sends the EAS calldata; the delegated attestation is signed, not sent, and advances by its own raw bytes', async () => {
    const c = chain();
    await c.revoke(h('5a'), h('0d'));
    expect(easIface.parseTransaction({ data: node.sent[0].data })!.name).toBe('revoke');

    // The EAS SDK asks the contract version before building attestByDelegation.
    node.call = (_to, data) => (data === id('version()').slice(0, 10) ? AbiCoder.defaultAbiCoder().encode(['string'], ['1.2.0']) : null);
    node.logs = attestedLogs;
    const signature = { v: 27, r: h('1'), s: h('2') };
    const prepared = await c.prepareAttestation(params(h('5a'), 9), Wallet.createRandom().address, signature, 0n);
    const raw = Transaction.from(prepared.raw);
    expect(raw.hash).toBe(prepared.txHash);
    expect(raw.chainId).toBe(8453n);
    expect(easIface.parseTransaction({ data: raw.data })!.name).toBe('attestByDelegation');
    expect(node.sent).toHaveLength(1);

    // Not on chain yet: the stored bytes are broadcast as they are.
    expect(await c.advanceAttestation(prepared, 0, false)).toEqual({ status: 'pending' });
    expect(node.sent).toHaveLength(2);
    expect(node.sent[1].serialized).toBe(prepared.raw);
    // A later run (fresh provider, no request cache) finds the receipt and reads the UID.
    expect(await chain().advanceAttestation(prepared, 0, false)).toEqual({ status: 'confirmed', uid: uidOf(prepared.txHash, 0), txHash: prepared.txHash });
    expect(node.sent).toHaveLength(2);
  });

  it('refuses to sign when the RPC is not Base mainnet', async () => {
    node.chainId = 1n;
    const error = await chain().attest(params(h('5a'), 1)).catch((e) => e);
    expect(error).toBeInstanceOf(ChainError);
    expect(error.message).toMatch(/network changed/);
    expect(node.methods).not.toContain('eth_sendRawTransaction');
  });

  it('ERC-8004 register and certify send the registry calldata unchanged', async () => {
    const identity = new Interface(['event Registered(uint256 indexed agentId, string agentURI, address indexed owner)', 'function register() returns (uint256)']);
    node.logs = (tx) => (tx.to === getAddress(IDENTITY_REGISTRY)
      ? [{ address: IDENTITY_REGISTRY, ...identity.encodeEventLog('Registered', [42n, '', licensr.address]) }]
      : []);
    const registry = createAgentRegistry({ rpcUrl: RPC_URL, licensrPrivateKey: licensr.privateKey });

    expect(await registry.register()).toEqual({ tokenId: 42n, txHash: node.sent[0].hash });
    expect(node.sent[0].data).toBe(identity.encodeFunctionData('register', []));
    expect(node.sent[0].chainId).toBe(8453n);

    const txHash = await registry.certify(42n, h('a1'), 'https://licensr.example/verify');
    const certify = node.sent[1];
    expect(txHash).toBe(certify.hash);
    expect(certify.to).toBe(getAddress(REPUTATION_REGISTRY));
    expect(certify.data).toBe(new Interface(REPUTATION_ABI).encodeFunctionData('giveFeedback', [
      42n, 100, 0, 'certification', h('a1'), '', 'https://licensr.example/verify', ZeroHash,
    ]));
  });

  it('ERC-8004 reads and writes fail on an RPC that is not Base mainnet, nothing is sent', async () => {
    node.chainId = 1n;
    const registry = createAgentRegistry({ rpcUrl: RPC_URL, licensrPrivateKey: licensr.privateKey });
    await expect(registry.balanceOf(licensr.address)).rejects.toBeInstanceOf(ChainError);
    await expect(registry.certify(1n, h('a1'), 'https://licensr.example/verify')).rejects.toBeInstanceOf(ChainError);
    expect(node.methods).not.toContain('eth_sendRawTransaction');
  });

  it('looks up historical ERC-8004 certification only from the trusted Licensr address', async () => {
    const registry = createAgentRegistry({ rpcUrl: RPC_URL });
    const reputation = new Interface(REPUTATION_ABI);
    const uid = h('a1');
    const matchingCall = reputation.encodeFunctionData('readAllFeedback', [42n, [licensr.address], 'certification', uid, true]);
    const empty = reputation.encodeFunctionResult('readAllFeedback', [[], [], [], [], [], [], []]);
    node.call = (to, data) => {
      if (getAddress(to) !== getAddress(REPUTATION_REGISTRY)) return null;
      if (data !== matchingCall) return empty;
      return reputation.encodeFunctionResult('readAllFeedback', [[licensr.address], [1n], [100n], [0], ['certification'], [uid], [true]]);
    };

    await expect(registry.hasCertification(42n, uid, licensr.address)).resolves.toBe(true);
    await expect(registry.hasCertification(43n, uid, licensr.address)).resolves.toBe(false);
    await expect(registry.hasCertification(42n, uid, ZeroAddress)).resolves.toBe(false);
    expect(node.sent).toHaveLength(0);
  });
});

describe('issuer CLI signs EAS delegations for Base mainnet only', () => {
  const env = { RPC_URL, SCHEMA_UID_ACCREDITATION: h('a'), SCHEMA_UID_MASTER: h('b'), SCHEMA_UID_AGENT: h('c') };
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    for (const [k, v] of Object.entries(env)) { saved[k] = process.env[k]; process.env[k] = v; }
    delete process.env.EAS_ADDRESS;
  });
  afterEach(() => {
    for (const k of Object.keys(env)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
  // The SDK derives the domain version by matching the contract's separator; this is EAS 1.3.0 on Base mainnet.
  const domainSeparator = TypedDataEncoder.hashDomain({ name: 'EAS', version: '1.3.0', chainId: 8453, verifyingContract: EAS_ADDRESS });
  const easCalls = (data: string) => {
    if (data.startsWith(easIface.getFunction('getDomainSeparator')!.selector)) return AbiCoder.defaultAbiCoder().encode(['bytes32'], [domainSeparator]);
    if (data.startsWith(easIface.getFunction('getNonce')!.selector)) return AbiCoder.defaultAbiCoder().encode(['uint256'], [5]);
    if (data === id('version()').slice(0, 10)) return AbiCoder.defaultAbiCoder().encode(['string'], ['1.3.0']);
    return null;
  };

  it('refuses before reading the EIP-712 domain or nonce when the RPC is on another chain (84532)', async () => {
    node.chainId = 84532n;
    node.call = (_to, data) => easCalls(data);
    const issuer = Wallet.createRandom();
    const signTypedData = vi.spyOn(issuer, 'signTypedData');
    await expect(issuerSigner(issuer)()).rejects.toThrow('RPC_URL is on chain 84532, expected Base mainnet 8453; refusing to sign');
    expect(node.methods).not.toContain('eth_call');
    expect(signTypedData).not.toHaveBeenCalled();
  });

  it('returns a Base mainnet EIP-712 domain and the nonce on chain 8453', async () => {
    node.call = (_to, data) => easCalls(data);
    const ctx = await issuerSigner(Wallet.createRandom())();
    expect(BigInt(ctx.delegated.config.chainId)).toBe(8453n);
    expect(ctx.nonce).toBe(5n);
  });
});

describe('[spec:STORY-0010/ac-daily-stats] FakeChain.multiAttest', () => {
  it('writes K attestations by Licensr in one transaction', async () => {
    const licensrAddress = Wallet.createRandom().address;
    const fake = new FakeChain(licensrAddress);
    const schema = h('C5');
    const items = [1, 2, 3].map((i) => params(schema, i));
    const { uids, txHash } = await fake.multiAttest([{ schema, items }, { schema: h('15'), items: [params(h('15'), 4)] }]);

    expect(fake.txCount).toBe(1);
    expect(txHash).toBe(keccak256(toBeHex(1, 32)));
    expect(new Set(uids).size).toBe(4);
    for (const [i, uid] of uids.entries()) {
      const a = await fake.getAttestation(uid);
      expect(a).toMatchObject({ uid, attester: licensrAddress, refUID: h(String(i + 1)), revocationTime: 0n });
      expect(a!.schema).toBe(i < 3 ? h('c5') : h('15'));
    }
    await expect(fake.multiAttest([{ schema, items: [] }])).rejects.toThrow();
    expect(fake.txCount).toBe(1);
  });
});

describe('ENS publish', () => {
  // viem's HTTP transport calls global fetch; answer Ethereum mainnet JSON-RPC in memory.
  const resolver = '0x00000000000000000000000000000000000000e5';
  let sent: Transaction[] = [];
  afterEach(() => vi.unstubAllGlobals());

  function stubEthereum(owner: string) {
    sent = [];
    const receipts = new Map<string, unknown>();
    const selector = (signature: string) => toFunctionSelector(signature);
    const calls: Record<string, () => Hex> = {
      [selector('findTokenId(string)')]: () => encodeAbiParameters([{ type: 'uint256' }], [1n]),
      [selector('ownerOf(uint256)')]: () => encodeAbiParameters([{ type: 'address' }], [owner as Hex]),
      [selector('getResolver(string)')]: () => encodeAbiParameters([{ type: 'address' }], [resolver]),
      [selector('getSubregistry(string)')]: () => encodeAbiParameters([{ type: 'address' }], [ZeroAddress as Hex]),
      [selector('findResolver(bytes)')]: () => encodeAbiParameters([{ type: 'address' }, { type: 'bytes32' }, { type: 'uint256' }], [resolver, ZeroHash as Hex, 0n]),
      [selector('getRecordId(bytes32)')]: () => encodeAbiParameters([{ type: 'uint256' }], [0n]),
      [selector('multicall(bytes[])')]: () => encodeAbiParameters([{ type: 'bytes[]' }], [[]]),
    };
    const handle = (method: string, params: any[]): unknown => {
      switch (method) {
        case 'eth_chainId': return '0x1';
        case 'eth_blockNumber': return toQuantity(HEAD);
        case 'eth_getTransactionCount': return '0x3';
        case 'eth_estimateGas': return toQuantity(150_000);
        case 'eth_maxPriorityFeePerGas': case 'eth_gasPrice': return toQuantity(1_000_000);
        case 'eth_getBlockByNumber': return {
          hash: BLOCK_HASH, parentHash: h('b0'), number: toQuantity(HEAD), timestamp: toQuantity(1_765_000_000), nonce: '0x0000000000000000',
          difficulty: '0x0', gasLimit: toQuantity(30_000_000), gasUsed: '0x0', miner: ZeroAddress, extraData: '0x',
          baseFeePerGas: toQuantity(1_000_000), logsBloom: '0x' + '00'.repeat(256), size: '0x0', transactions: [],
        };
        case 'eth_call': {
          const answer = calls[(params[0].data as string).slice(0, 10)];
          if (!answer) throw new RpcError(3, 'execution reverted', '0x');
          return answer();
        }
        case 'eth_sendRawTransaction': {
          const tx = Transaction.from(params[0]);
          sent.push(tx);
          receipts.set(tx.hash!, {
            transactionHash: tx.hash, transactionIndex: '0x0', blockHash: BLOCK_HASH, blockNumber: toQuantity(HEAD - 5),
            from: tx.from!.toLowerCase(), to: tx.to!.toLowerCase(), contractAddress: null, cumulativeGasUsed: '0x5208', gasUsed: '0x5208',
            effectiveGasPrice: toQuantity(1_000_000), logsBloom: '0x' + '00'.repeat(256), status: '0x1', type: '0x2', logs: [],
          });
          return tx.hash;
        }
        case 'eth_getTransactionReceipt': return receipts.get(params[0]) ?? null;
        default: throw new RpcError(-32601, `unsupported method ${method}`);
      }
    };
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const p = JSON.parse(init.body);
      let body: unknown;
      try {
        body = { jsonrpc: '2.0', id: p.id, result: handle(p.method, p.params) };
      } catch (e) {
        const error = e as RpcError;
        body = { jsonrpc: '2.0', id: p.id, error: { code: error.code, message: error.message, data: error.data } };
      }
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    });
  }

  const name = 'issuer.licensr.eth';
  const records = { address: '0x00000000000000000000000000000000000000a1', texts: { [ensKeys.accreditation]: h('ac') } };
  const multicall = (wireName: Hex) => encodeFunctionData({ abi: resolverAbi, functionName: 'multicall', args: [[
    encodeFunctionData({ abi: resolverAbi, functionName: 'setAddress', args: [wireName, BigInt(0x80000000 + 8453), records.address as Hex] }),
    encodeFunctionData({ abi: resolverAbi, functionName: 'setText', args: [wireName, ensKeys.accreditation, h('ac')] }),
  ]] });
  // DNS wire format of issuer.licensr.eth
  const wireName = ('0x06' + Buffer.from('issuer').toString('hex') + '07' + Buffer.from('licensr').toString('hex') + '03' +
    Buffer.from('eth').toString('hex') + '00') as Hex;

  it('sends one resolver multicall with unchanged calldata', async () => {
    stubEthereum(licensr.address);
    const ens = createEnsNames({ rpcUrl: 'http://fake-eth.invalid', parent: 'licensr.eth', owner: licensr.address, privateKey: licensr.privateKey });
    const txHash = await ens.publish!(name, records);

    expect(sent).toHaveLength(1);
    const [tx] = sent;
    expect(txHash).toBe(tx.hash);
    expect(tx.chainId).toBe(1n);
    expect(tx.nonce).toBe(3);
    expect(tx.data).toBe(multicall(wireName));
  });

  it('without a signing key the names are read-only', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const ens = createEnsNames({ rpcUrl: 'http://fake-eth.invalid', parent: 'licensr.eth', owner: licensr.address });
    expect(ens.publish).toBeUndefined();
    expect(typeof ens.read).toBe('function');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------
// Review W2: private key loading, schema registration checks.

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TSX = fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url));
/** Runs a script with a minimal environment: no inherited secrets and no .env file. */
async function cli(script: string, args: string[], env: Record<string, string>) {
  const base = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', TMPDIR: process.env.TMPDIR ?? '', DOTENV_CONFIG_PATH: `${ROOT}test/.env.none` };
  try {
    const { stdout, stderr } = await promisify(execFile)(TSX, [script, ...args], { cwd: ROOT, env: { ...base, ...env }, timeout: 30_000 });
    return { code: 0, stdout, stderr };
  } catch (e) {
    const error = e as { code: number; stdout: string; stderr: string };
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}

describe('[review W2] Licensr private key loading never echoes the key', () => {
  const key = Wallet.createRandom().privateKey;
  const hidden = (e: unknown) => {
    const text = `${(e as Error).message}\n${(e as Error).stack}`;
    expect(text).not.toContain(key.slice(2, 22));
    expect(text).not.toContain(key.slice(-20));
    return (e as Error).message;
  };
  const failure = (value: string) => {
    try {
      requirePrivateKey('LICENSR_PRIVATE_KEY', { LICENSR_PRIVATE_KEY: value });
    } catch (e) {
      return hidden(e);
    }
    throw new Error('expected a failure');
  };

  it('trims a trailing newline and loads the key with or without 0x', () => {
    expect(requirePrivateKey('LICENSR_PRIVATE_KEY', { LICENSR_PRIVATE_KEY: `${key}\n` })).toBe(key);
    for (const value of [key, key.slice(2)]) {
      expect(requirePrivateKey('LICENSR_PRIVATE_KEY', { LICENSR_PRIVATE_KEY: value })).toBe(key);
      const config = loadConfig({
        LICENSR_PRIVATE_KEY: ` ${value}\r\n`, ADMIN_TOKEN: 't', SCHEMA_UID_ACCREDITATION: h('A'), SCHEMA_UID_MASTER: h('B'), SCHEMA_UID_AGENT: h('C'),
      });
      expect(config.licensrPrivateKey).toBe(key);
      expect(config.licensrAddress).toBe(new Wallet(key).address);
    }
  });

  it('rejects malformed keys with an error that names only the variable', () => {
    expect(failure(`${key.slice(0, 30)}\n${key.slice(30)}`)).toBe('LICENSR_PRIVATE_KEY must be 64 hex characters, optionally prefixed with 0x');
    expect(failure(`${key.slice(0, -1)}z\n`)).toMatch(/^LICENSR_PRIVATE_KEY must be/);
    expect(failure(`0X${key.slice(2)}`)).toMatch(/^LICENSR_PRIVATE_KEY must be/);
    expect(failure(key.slice(3))).toMatch(/^LICENSR_PRIVATE_KEY must be/);
    expect(failure('0'.repeat(64))).toBe('LICENSR_PRIVATE_KEY is not a valid secp256k1 private key');
    expect(failure(`0x${'0'.repeat(64)}`)).toBe('LICENSR_PRIVATE_KEY is not a valid secp256k1 private key');
    expect(() => loadConfig({ LICENSR_PRIVATE_KEY: `${key.slice(0, 30)}\n${key.slice(30)}`, ADMIN_TOKEN: 't' })).toThrow(/^LICENSR_PRIVATE_KEY must be/);
  });

  it('register-schemas CLI fails on a bad key before any network call, without printing it', async () => {
    const result = await cli('scripts/register-schemas.ts', [], {
      LICENSR_PRIVATE_KEY: `${key.slice(0, 30)}\n${key.slice(30)}\n`, RPC_URL: 'http://127.0.0.1:9',
    });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('LICENSR_PRIVATE_KEY must be 64 hex characters, optionally prefixed with 0x');
    expect(result.stdout + result.stderr).not.toContain(key.slice(2, 22));
    expect(result.stdout + result.stderr).not.toContain('Licensr address');
  }, 60_000);
});

describe('[review W2] register-schemas checks the registry, reads and the Registered event', () => {
  const REGISTRY = BASE.schemaRegistryAddress;
  const registryIface = new SchemaRegistry(REGISTRY).contract.interface;
  const getSchemaSelector = registryIface.getFunction('getSchema')!.selector;
  const all = Object.values(SCHEMAS);
  const record = (uid: string, schema = '', resolver: string = ZeroAddress, revocable = true) =>
    registryIface.encodeFunctionResult('getSchema', [[uid, resolver, revocable, schema]]);
  const empty = () => record(ZeroHash);
  /** The registry's Registered event for the schema in a register() calldata. */
  const registered = (tx: Transaction, format: 'current' | 'legacy' = 'current'): RpcLog => {
    const [schema] = registryIface.parseTransaction({ data: tx.data })!.args;
    const uid = schemaUid(schema);
    if (format === 'legacy') {
      const legacy = new Interface(['event Registered(bytes32 indexed uid, address registerer)']);
      return { address: REGISTRY, ...legacy.encodeEventLog('Registered', [uid, licensr.address]) };
    }
    return { address: REGISTRY, ...registryIface.encodeEventLog('Registered', [uid, licensr.address, [uid, ZeroAddress, true, schema]]) };
  };
  const run = async () => {
    const lines: string[] = [];
    const wallet = new Wallet(licensr.privateKey, new JsonRpcProvider(RPC_URL, 8453));
    await registerSchemas({ wallet, registryAddress: REGISTRY, report: (kind, uid, note) => lines.push(`${kind} ${uid} ${note}`) });
    return lines;
  };

  it('stops when there is no contract at the registry address', async () => {
    node.code = () => '0x';
    await expect(run()).rejects.toThrow(/No contract at SchemaRegistry address/);
    expect(node.methods).not.toContain('eth_call');
    expect(node.methods).not.toContain('eth_sendRawTransaction');
  });

  it.each([
    ['an RPC error', () => { throw new RpcError(-32000, 'header not found'); }],
    ['a revert', () => null],
    ['undecodable data', () => '0x1234'],
  ])('stops on %s while reading instead of registering', async (_name, answer) => {
    node.call = answer as () => string | null;
    await expect(run()).rejects.toThrow();
    expect(node.methods).not.toContain('eth_sendRawTransaction');
  });

  it('stops on an unexpected record', async () => {
    node.call = () => record(h('99'), 'other');
    await expect(run()).rejects.toThrow(/returned record/);
    node.call = (_to, data) => (data.startsWith(getSchemaSelector) ? record(schemaUid(all[0]), all[0], '0x00000000000000000000000000000000000000e5') : null);
    await expect(run()).rejects.toThrow(/does not match/);
    expect(node.methods).not.toContain('eth_sendRawTransaction');
  });

  it('reports registered schemas without sending', async () => {
    node.call = (_to, data) => {
      const uid = registryIface.decodeFunctionData('getSchema', data)[0];
      return record(uid, all.find((s) => schemaUid(s) === uid));
    };
    const lines = await run();
    expect(lines).toHaveLength(6);
    expect(lines.every((l) => l.endsWith('already registered'))).toBe(true);
    expect(node.sent).toEqual([]);
  });

  it('registers missing schemas and confirms each UID by the Registered event', async () => {
    node.call = empty;
    node.logs = (tx) => [registered(tx, node.sent.length % 2 ? 'legacy' : 'current')];
    const lines = await run();
    expect(node.sent).toHaveLength(6);
    expect(node.sent.every((tx) => tx.to === getAddress(REGISTRY) && tx.chainId === 8453n)).toBe(true);
    expect(node.sent.map((tx) => tx.data)).toEqual(all.map((schema) => registryIface.encodeFunctionData('register', [schema, ZeroAddress, true])));
    expect(lines.map((l) => l.split(' ').slice(0, 2).join(' '))).toEqual(Object.entries(SCHEMAS).map(([k, s]) => `${k} ${schemaUid(s)}`));
    expect(lines.every((l, i) => l.endsWith(`registered, tx ${node.sent[i].hash}`))).toBe(true);
  });

  it.each([
    ['no Registered event', () => []],
    ['a Registered event from another address', (tx: Transaction) => [{ ...registered(tx), address: EAS_ADDRESS }]],
    ['a Registered event for another UID', (tx: Transaction) => {
      const log = registered(tx);
      return [{ ...log, topics: [log.topics[0], h('77'), ...log.topics.slice(2)] }];
    }],
  ])('stops after a transaction with %s', async (_name, logs) => {
    node.call = empty;
    node.logs = logs as (tx: Transaction) => RpcLog[];
    await expect(run()).rejects.toThrow(/did not register accreditation/);
    expect(node.sent).toHaveLength(1);
  });
});
