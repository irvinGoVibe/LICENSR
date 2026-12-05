import type { Delegated, Signature } from '@ethereum-attestation-service/eas-sdk';
import { EAS, ZERO_BYTES32 } from './sdk.js';
import { JsonRpcProvider, Transaction, Wallet, type TransactionReceipt, type TransactionRequest } from 'ethers';
import type { Hex } from 'viem';
import { withBuilderCode } from './builder-code.js';

/** On-chain attestation as read from EAS (only the fields the service uses). */
export interface Attestation {
  uid: string;
  schema: string;
  attester: string;
  recipient: string;
  refUID: string;
  time?: bigint;
  expirationTime: bigint;
  revocationTime: bigint;
  data: string;
}

export interface AttestParams {
  schema: string;
  recipient: string;
  expirationTime: bigint;
  refUID: string;
  data: string;
}

export interface WriteResult {
  uid: string;
  txHash: string;
}

/** One schema group of an EAS multiAttest. Every item's `schema` must equal the group's. */
export interface MultiAttestRequest {
  schema: string;
  items: AttestParams[];
}

export interface MultiWriteResult {
  /** UIDs in the order of the requests and their items. */
  uids: string[];
  txHash: string;
}

export interface PreparedAttestation {
  raw: string;
  txHash: string;
}

export type AttestationProgress =
  | { status: 'pending' }
  | { status: 'failed' }
  | ({ status: 'confirmed' } & WriteResult);

/** Everything the service needs from EAS. Real implementation below; tests use an in-memory fake. */
export interface Chain {
  getAttestation(uid: string): Promise<Attestation | null>;
  getNonce(address: string): Promise<bigint>;
  getDelegated(): Promise<Delegated>;
  /** Attest signed by the Licensr key. */
  attest(p: AttestParams): Promise<WriteResult>;
  /** Revoke signed by the Licensr key. */
  revoke(schema: string, uid: string): Promise<WriteResult>;
  /** One EAS multiAttest transaction signed by the Licensr key. */
  multiAttest(requests: MultiAttestRequest[]): Promise<MultiWriteResult>;
  attestByDelegation(p: AttestParams, attester: string, signature: Signature, deadline: bigint): Promise<WriteResult>;
  prepareAttestation(p: AttestParams, attester: string, signature: Signature, deadline: bigint): Promise<PreparedAttestation>;
  advanceAttestation(tx: PreparedAttestation, deadline: number, wait: boolean): Promise<AttestationProgress>;
  revokeByDelegation(schema: string, uid: string, revoker: string, signature: Signature, deadline: bigint): Promise<WriteResult>;
}

/** RPC / EAS failure → HTTP 502 chain_unavailable. */
export class ChainError extends Error {}

/** Rejects a multiAttest the EAS contract would revert (empty groups) or a mislabeled item, before any RPC call. */
export function assertMultiAttest(requests: MultiAttestRequest[]): void {
  if (requests.length === 0) throw new Error('multiAttest needs at least one request');
  for (const { schema, items } of requests) {
    if (items.length === 0) throw new Error(`multiAttest request for schema ${schema} has no items`);
    if (items.some((p) => p.schema.toLowerCase() !== schema.toLowerCase()))
      throw new Error(`multiAttest item schema differs from its request schema ${schema}`);
  }
}

async function wrap<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw new ChainError(e instanceof Error ? e.message : String(e));
  }
}

/**
 * Confirmations to wait for on every write. The public RPC is load-balanced and a node can lag
 * a block or two, so a read right after a 1-confirmation write may miss it (~2 s per block).
 */
const CONFIRMATIONS = 3;

export function createEasChain(opts: {
  rpcUrl: string;
  easAddress: string;
  privateKey: string;
  /** Expected network; the provider refuses to read or sign on an RPC of another chain. Unset → whatever the RPC reports. */
  chainId?: bigint;
  /** ERC-8021 builder code appended to the calldata of every write; unset → calldata unchanged. */
  builderCode?: string;
}): Chain {
  const provider = new JsonRpcProvider(opts.rpcUrl, opts.chainId === undefined ? undefined : Number(opts.chainId));
  const wallet = new Wallet(opts.privateKey, provider);
  const eas = new EAS(opts.easAddress);
  eas.connect(wallet);
  let delegated: Promise<Delegated> | undefined;

  const delegatedTransaction = (p: AttestParams, attester: string, signature: Signature, deadline: bigint) =>
    eas.attestByDelegation({ schema: p.schema, data: { ...p, revocable: true, value: 0n }, attester, signature, deadline });

  // The EAS SDK only builds the calldata; Licensr signs and sends it with the builder code appended.
  const attributed = <T extends { data: string }>(request: T): T =>
    ({ ...request, data: withBuilderCode(request.data as Hex, opts.builderCode) });

  async function send(request: TransactionRequest & { data: string }): Promise<TransactionReceipt> {
    const response = await wallet.sendTransaction(attributed(request));
    const receipt = await response.wait(CONFIRMATIONS);
    if (!receipt) throw new Error(`Unable to confirm transaction ${response.hash}`);
    return receipt;
  }

  /** UIDs of the EAS `Attested` events, in log order (= request order for multiAttest). */
  function attestedUids(receipt: TransactionReceipt): string[] {
    const uids: string[] = [];
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== opts.easAddress.toLowerCase()) continue;
      const event = eas.contract.interface.parseLog({ topics: [...log.topics], data: log.data });
      if (event?.name === 'Attested') uids.push(String(event.args.uid));
    }
    return uids;
  }

  function attestedUid(receipt: TransactionReceipt): string {
    const [uid] = attestedUids(receipt);
    if (!uid) throw new Error('Confirmed transaction did not produce an EAS UID');
    return uid;
  }

  function attestationResult(receipt: TransactionReceipt): AttestationProgress {
    if (receipt.status !== 1) return { status: 'failed' };
    return { status: 'confirmed', uid: attestedUid(receipt), txHash: receipt.hash };
  }

  return {
    getAttestation: (uid) =>
      wrap(async () => {
        const a = await eas.getAttestation(uid);
        if (!a || a.uid === ZERO_BYTES32) return null;
        return {
          uid: a.uid,
          schema: a.schema,
          attester: a.attester,
          recipient: a.recipient,
          refUID: a.refUID,
          time: BigInt(a.time),
          expirationTime: BigInt(a.expirationTime),
          revocationTime: BigInt(a.revocationTime),
          data: a.data,
        };
      }),
    getNonce: (address) => wrap(() => eas.getNonce(address)),
    getDelegated: () => (delegated ??= wrap(async () => eas.getDelegated())),
    attest: (p) =>
      wrap(async () => {
        const tx = await eas.attest({ schema: p.schema, data: { ...p, revocable: true, value: 0n } });
        const receipt = await send(tx.data);
        return { uid: attestedUid(receipt), txHash: receipt.hash };
      }),
    revoke: (schema, uid) =>
      wrap(async () => {
        const tx = await eas.revoke({ schema, data: { uid, value: 0n } });
        const receipt = await send(tx.data);
        return { uid, txHash: receipt.hash };
      }),
    multiAttest: async (requests) => {
      assertMultiAttest(requests);
      return wrap(async () => {
        const tx = await eas.multiAttest(requests.map(({ schema, items }) => ({
          schema,
          data: items.map((p) => ({ ...p, revocable: true, value: 0n })),
        })));
        const receipt = await send(tx.data);
        const uids = attestedUids(receipt);
        const expected = requests.reduce((n, r) => n + r.items.length, 0);
        if (uids.length !== expected) throw new Error(`multiAttest produced ${uids.length} EAS UIDs, expected ${expected}`);
        return { uids, txHash: receipt.hash };
      });
    },
    attestByDelegation: (p, attester, signature, deadline) =>
      wrap(async () => {
        const tx = await delegatedTransaction(p, attester, signature, deadline);
        const receipt = await send(tx.data);
        return { uid: attestedUid(receipt), txHash: receipt.hash };
      }),
    prepareAttestation: (p, attester, signature, deadline) =>
      wrap(async () => {
        const request = await delegatedTransaction(p, attester, signature, deadline);
        const raw = await wallet.signTransaction(await wallet.populateTransaction(attributed(request.data)));
        return { raw, txHash: Transaction.from(raw).hash! };
      }),
    advanceAttestation: (tx, deadline, wait) =>
      wrap(async () => {
        const signed = Transaction.from(tx.raw);
        if (signed.hash !== tx.txHash || signed.from !== wallet.address)
          throw new Error('Stored attestation transaction does not match the relayer');

        const [head, receipt] = await Promise.all([provider.getBlockNumber(), provider.getTransactionReceipt(tx.txHash)]);
        const finalBlock = head - CONFIRMATIONS + 1;
        if (receipt && receipt.blockNumber <= finalBlock) return attestationResult(receipt);

        if (!receipt) {
          const [nonce, block] = await Promise.all([
            provider.getTransactionCount(wallet.address, finalBlock),
            deadline ? provider.getBlock(finalBlock) : null,
          ]);
          if (nonce > signed.nonce || (block && block.timestamp > deadline)) {
            // A load-balanced RPC can briefly expose the new nonce before serving the receipt.
            if (await provider.getTransactionReceipt(tx.txHash)) return { status: 'pending' };
            return { status: 'failed' };
          }
          if (!(await provider.getTransaction(tx.txHash))) {
            try {
              await provider.broadcastTransaction(tx.raw);
            } catch (error) {
              // The write may have reached another RPC node. Only ever retry the same bytes.
              if (!(await provider.getTransaction(tx.txHash))) throw error;
            }
          }
        }

        if (!wait) return { status: 'pending' };
        const confirmed = await provider.waitForTransaction(tx.txHash, CONFIRMATIONS, 20_000);
        return confirmed ? attestationResult(confirmed) : { status: 'pending' };
      }),
    revokeByDelegation: (schema, uid, revoker, signature, deadline) =>
      wrap(async () => {
        const tx = await eas.revokeByDelegation({ schema, data: { uid, value: 0n }, revoker, signature, deadline });
        const receipt = await send(tx.data);
        return { uid, txHash: receipt.hash };
      }),
  };
}
