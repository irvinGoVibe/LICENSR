import { gunzipSync, gzipSync } from 'node:zlib';
import {
  concatHex, encodeAbiParameters, keccak256, recoverTypedDataAddress,
  type Address, type Hex,
} from 'viem';
import { privateKeyToAccount, type LocalAccount } from 'viem/accounts';

export type ReceiptKind = 1 | 2 | 3;

export interface Receipt {
  certificateUid: Hex;
  acceptor: Address;
  kind: ReceiptKind;
  jobIdHash: Hex;
  requestHash: Hex;
  agentSigHash: Hex;
  receiptId: Hex;
  timestamp: number;
}

export type SignedReceipt = Receipt & { acceptorSig: Hex };
type ReceiptSlot = 'presented' | 'outcome';

export const RECEIPT_DOMAIN = (chainId: number) => ({ name: 'Licensr Receipt', version: '1', chainId });

export const RECEIPT_TYPES = {
  Receipt: [
    { name: 'certificateUid', type: 'bytes32' },
    { name: 'acceptor', type: 'address' },
    { name: 'kind', type: 'uint8' },
    { name: 'jobIdHash', type: 'bytes32' },
    { name: 'requestHash', type: 'bytes32' },
    { name: 'agentSigHash', type: 'bytes32' },
    { name: 'receiptId', type: 'bytes32' },
    { name: 'timestamp', type: 'uint64' },
  ],
} as const;

const RECEIPT_ID_TYPES = [{ type: 'uint256' }, { type: 'address' }, { type: 'bytes32' }, { type: 'string' }] as const;
const SIGNED_FIELDS = [...RECEIPT_TYPES.Receipt.map(({ name }) => name), 'acceptorSig'];
const SECP256K1_HALF_ORDER = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;

const lowerHex = (value: Hex): Hex => value.toLowerCase() as Hex;

function canonicalReceipt(receipt: Receipt): Receipt {
  return {
    certificateUid: lowerHex(receipt.certificateUid),
    acceptor: lowerHex(receipt.acceptor),
    kind: receipt.kind,
    jobIdHash: lowerHex(receipt.jobIdHash),
    requestHash: lowerHex(receipt.requestHash),
    agentSigHash: lowerHex(receipt.agentSigHash),
    receiptId: lowerHex(receipt.receiptId),
    timestamp: receipt.timestamp === 0 ? 0 : receipt.timestamp,
  };
}

function typedReceipt(chainId: number, receipt: Receipt) {
  const message = { ...canonicalReceipt(receipt), timestamp: BigInt(receipt.timestamp) };
  return { domain: RECEIPT_DOMAIN(chainId), types: RECEIPT_TYPES, primaryType: 'Receipt', message } as const;
}

export async function signReceipt(
  signer: Hex | Pick<LocalAccount, 'signTypedData'>,
  chainId: number,
  receipt: Receipt,
): Promise<SignedReceipt> {
  const account = typeof signer === 'string' ? privateKeyToAccount(signer) : signer;
  const canonical = canonicalReceipt(receipt);
  const signature = await account.signTypedData(typedReceipt(chainId, canonical));
  return { ...canonical, acceptorSig: lowerHex(signature) };
}

export async function verifyReceiptSignature(chainId: number, signed: SignedReceipt): Promise<boolean> {
  if (!isCanonicalSignature(signed.acceptorSig)) return false;
  try {
    const address = await recoverTypedDataAddress({ ...typedReceipt(chainId, signed), signature: signed.acceptorSig });
    return lowerHex(address) === lowerHex(signed.acceptor);
  } catch {
    return false;
  }
}

export function receiptId(chainId: number, acceptor: Address, requestHash: Hex, slot: ReceiptSlot): Hex {
  return keccak256(encodeAbiParameters(RECEIPT_ID_TYPES, [BigInt(chainId), lowerHex(acceptor), requestHash, slot]));
}

export function slotOf(kind: ReceiptKind): ReceiptSlot {
  return kind === 1 ? 'presented' : 'outcome';
}

function isLowerHex(value: unknown, bytes: number): value is Hex {
  return typeof value === 'string' && value.length === 2 + bytes * 2
    && value.startsWith('0x') && !/[^0-9a-f]/.test(value.slice(2));
}

function isCanonicalSignature(value: unknown): value is Hex {
  if (!isLowerHex(value, 65)) return false;
  const v = value.slice(-2);
  if (v !== '1b' && v !== '1c') return false;
  const s = BigInt(`0x${value.slice(66, 130)}`);
  return s > 0n && s <= SECP256K1_HALF_ORDER;
}

function parseShape(value: unknown): SignedReceipt | string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'Expected a receipt object';
  if (Reflect.ownKeys(value).length !== SIGNED_FIELDS.length || SIGNED_FIELDS.some((field) => !Object.hasOwn(value, field))) {
    return 'Unexpected or missing receipt fields';
  }

  const { certificateUid, acceptor, kind, jobIdHash, requestHash, agentSigHash, receiptId, timestamp, acceptorSig } =
    value as Record<string, unknown>;
  if (!isLowerHex(certificateUid, 32)) return 'Invalid certificateUid';
  if (!isLowerHex(acceptor, 20)) return 'Invalid acceptor';
  if (kind !== 1 && kind !== 2 && kind !== 3) return 'Invalid kind';
  if (!isLowerHex(jobIdHash, 32)) return 'Invalid jobIdHash';
  if (!isLowerHex(requestHash, 32)) return 'Invalid requestHash';
  if (!isLowerHex(agentSigHash, 32)) return 'Invalid agentSigHash';
  if (!isLowerHex(receiptId, 32)) return 'Invalid receiptId format';
  if (typeof timestamp !== 'number' || !Number.isInteger(timestamp) || timestamp < 0 || timestamp > 2 ** 53) {
    return 'Invalid timestamp';
  }
  if (!isCanonicalSignature(acceptorSig)) return 'Invalid acceptorSig: expected a 65-byte low-s signature with v 27 or 28';
  return { certificateUid, acceptor, kind, jobIdHash, requestHash, agentSigHash, receiptId, timestamp, acceptorSig };
}

export function parseSignedReceipt(value: unknown, chainId: number): SignedReceipt | string {
  const receipt = parseShape(value);
  if (typeof receipt === 'string') return receipt;
  if (receipt.receiptId !== receiptId(chainId, receipt.acceptor, receipt.requestHash, slotOf(receipt.kind))) {
    return 'receiptId does not match the receipt';
  }
  return receipt;
}

export function receiptLeaf(receipt: Receipt): Hex {
  const r = canonicalReceipt(receipt);
  const encoded = encodeAbiParameters(RECEIPT_TYPES.Receipt, [
    r.certificateUid, r.acceptor, r.kind, r.jobIdHash, r.requestHash, r.agentSigHash, r.receiptId, BigInt(r.timestamp),
  ]);
  return keccak256(keccak256(encoded));
}

export function orderReceipts<T extends Receipt>(receipts: readonly T[]): T[] {
  return [...receipts].sort((a, b) => {
    const aKey = lowerHex(a.certificateUid) + lowerHex(a.receiptId);
    const bKey = lowerHex(b.certificateUid) + lowerHex(b.receiptId);
    return aKey < bKey ? -1 : aKey > bKey ? 1 : 0;
  });
}

function hashPair(left: Hex, right: Hex): Hex {
  return keccak256(concatHex(left <= right ? [left, right] : [right, left]));
}

/** Use OZ-compatible double-hashed leaves and sorted pair hashes. Epochs order their leaves by
 * (certificateUid, receiptId). Pair adjacent nodes from left to right at each level and promote
 * the final node unchanged when the level has odd length. This layout differs from StandardMerkleTree.of. */
export function buildMerkle(leaves: readonly Hex[]): { root: Hex; proof(index: number): Hex[] } {
  if (leaves.length === 0) throw new Error('Cannot build a Merkle tree without leaves');
  const levels = [leaves.map(lowerHex)];
  let level = levels[0];
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? hashPair(level[i], level[i + 1]) : level[i]);
    }
    levels.push(next);
    level = next;
  }
  return {
    root: level[0],
    proof(index) {
      if (!Number.isInteger(index) || index < 0 || index >= levels[0].length) throw new RangeError('Invalid leaf index');
      const proof: Hex[] = [];
      for (const level of levels.slice(0, -1)) {
        const sibling = index % 2 === 0 ? index + 1 : index - 1;
        if (sibling < level.length) proof.push(level[sibling]);
        index = Math.floor(index / 2);
      }
      return proof;
    },
  };
}

export function verifyMerkleProof(leaf: Hex, proof: readonly Hex[], root: Hex): boolean {
  return proof.reduce((hash, sibling) => hashPair(hash, lowerHex(sibling)), lowerHex(leaf)) === lowerHex(root);
}

export function epochId(epochStartUnix: number): string {
  return new Date(epochStartUnix * 1000).toISOString().slice(0, 13);
}

export function epochFileName(id: string): string {
  return `epoch-${id}.jsonl.gz`;
}

export function encodeEpochFile(orderedSignedReceipts: readonly SignedReceipt[]): Uint8Array {
  const jsonl = orderedSignedReceipts.map((receipt) => JSON.stringify({
    ...canonicalReceipt(receipt), acceptorSig: lowerHex(receipt.acceptorSig),
  }) + '\n').join('');
  const file = gzipSync(jsonl, { level: 6 });
  file[9] = 0xff; // The OS field is unspecified so the gzip header stays the same across platforms.
  return file;
}

export function decodeEpochFile(bytes: Uint8Array, chainId?: number): SignedReceipt[] {
  const jsonl = gunzipSync(bytes).toString('utf8');
  const lines = jsonl.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines.map((line, index) => {
    const value: unknown = JSON.parse(line);
    const receipt = chainId === undefined ? parseShape(value) : parseSignedReceipt(value, chainId);
    if (typeof receipt === 'string') throw new Error(`Invalid receipt on epoch line ${index + 1}: ${receipt}`);
    return receipt;
  });
}

export function epochDataHash(bytes: Uint8Array): Hex {
  return keccak256(bytes);
}

export function buildEpoch(signedReceipts: readonly SignedReceipt[]) {
  const ordered = orderReceipts(signedReceipts);
  const tree = buildMerkle(ordered.map(receiptLeaf));
  const proofs = new Map<Hex, Hex[]>();
  for (const [index, receipt] of ordered.entries()) {
    const id = lowerHex(receipt.receiptId);
    if (proofs.has(id)) throw new Error(`Duplicate receiptId in epoch: ${id}`);
    proofs.set(id, tree.proof(index));
  }
  const file = encodeEpochFile(ordered);
  return { ordered, root: tree.root, count: ordered.length, proofs, file, dataHash: epochDataHash(file) };
}
