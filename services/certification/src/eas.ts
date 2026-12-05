import type { Delegated, Signature } from '@ethereum-attestation-service/eas-sdk';
import { EAS, ZERO_BYTES32 } from './sdk.js';
import { JsonRpcProvider, Wallet } from 'ethers';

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

/** Everything the service needs from EAS. Real implementation below; tests use an in-memory fake. */
export interface Chain {
  getAttestation(uid: string): Promise<Attestation | null>;
  getNonce(address: string): Promise<bigint>;
  getDelegated(): Promise<Delegated>;
  /** Attest signed by the Licensr key. */
  attest(p: AttestParams): Promise<WriteResult>;
  /** Revoke signed by the Licensr key. */
  revoke(schema: string, uid: string): Promise<WriteResult>;
  attestByDelegation(p: AttestParams, attester: string, signature: Signature, deadline: bigint): Promise<WriteResult>;
  revokeByDelegation(schema: string, uid: string, revoker: string, signature: Signature, deadline: bigint): Promise<WriteResult>;
}

/** RPC / EAS failure → HTTP 502 chain_unavailable. */
export class ChainError extends Error {}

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

export function createEasChain(opts: { rpcUrl: string; easAddress: string; privateKey: string }): Chain {
  const provider = new JsonRpcProvider(opts.rpcUrl);
  const wallet = new Wallet(opts.privateKey, provider);
  const eas = new EAS(opts.easAddress);
  eas.connect(wallet);
  let delegated: Promise<Delegated> | undefined;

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
        const uid = await tx.wait(CONFIRMATIONS);
        return { uid, txHash: tx.receipt!.hash };
      }),
    revoke: (schema, uid) =>
      wrap(async () => {
        const tx = await eas.revoke({ schema, data: { uid, value: 0n } });
        await tx.wait(CONFIRMATIONS);
        return { uid, txHash: tx.receipt!.hash };
      }),
    attestByDelegation: (p, attester, signature, deadline) =>
      wrap(async () => {
        const tx = await eas.attestByDelegation({
          schema: p.schema,
          data: { ...p, revocable: true, value: 0n },
          attester,
          signature,
          deadline,
        });
        const uid = await tx.wait(CONFIRMATIONS);
        return { uid, txHash: tx.receipt!.hash };
      }),
    revokeByDelegation: (schema, uid, revoker, signature, deadline) =>
      wrap(async () => {
        const tx = await eas.revokeByDelegation({ schema, data: { uid, value: 0n }, revoker, signature, deadline });
        await tx.wait(CONFIRMATIONS);
        return { uid, txHash: tx.receipt!.hash };
      }),
  };
}
