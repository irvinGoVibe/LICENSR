import type { Signature } from '@ethereum-attestation-service/eas-sdk';
import { Delegated, ZERO_BYTES32 } from '../src/sdk.js';
import { concat, keccak256, toBeHex } from 'ethers';
import {
  assertMultiAttest, type AttestationProgress, type AttestParams, type Attestation, type Chain,
  type MultiAttestRequest, type PreparedAttestation,
} from '../src/eas.js';
import { attestMessage, revokeMessage, verifyAttestSignature, verifyRevokeSignature } from '../src/requests.js';

export const EAS_ADDRESS = '0x4200000000000000000000000000000000000021';

/** In-memory EAS: no network. Re-checks delegated signatures like the contract and bumps nonces. */
export class FakeChain implements Chain {
  readonly store = new Map<string, Attestation>();
  readonly nonces = new Map<string, bigint>();
  /** Number of "transactions" sent. */
  txCount = 0;
  now = 1_000_000n;
  beforeConfirm: Promise<void> | undefined;
  rejectPrepared = false;
  private readonly prepared = new Map<string, [AttestParams, string, Signature, bigint]>();
  private readonly advanced = new Map<string, Promise<AttestationProgress>>();
  readonly delegated = new Delegated({ address: EAS_ADDRESS, chainId: 8453n, version: '1.2.0' }, null as never);

  constructor(readonly licensrAddress: string) {}

  private tx() {
    this.txCount++;
    return keccak256(toBeHex(this.txCount, 32));
  }

  /** Direct write with any attester (used to simulate a foreign signer writing to EAS). */
  put(p: AttestParams, attester: string) {
    const txHash = this.tx();
    const uid = keccak256(txHash);
    this.store.set(uid, { uid, attester, revocationTime: 0n, ...p, schema: p.schema.toLowerCase() });
    return { uid, txHash };
  }

  /** Indexer stand-in: agent certificates of a recipient, newest first. */
  listByRecipient(schema: string, recipient: string) {
    return [...this.store.values()]
      .filter((a) => a.schema === schema.toLowerCase() && a.recipient.toLowerCase() === recipient.toLowerCase())
      .reverse()
      .map((a) => ({ uid: a.uid, issuedAt: Number(this.now) }));
  }

  async getAttestation(uid: string) {
    return this.store.get(uid.toLowerCase()) ?? null;
  }
  async getNonce(a: string) {
    return this.nonces.get(a.toLowerCase()) ?? 0n;
  }
  async getDelegated() {
    return this.delegated;
  }
  async attest(p: AttestParams) {
    return this.put(p, this.licensrAddress);
  }
  async revoke(_schema: string, uid: string) {
    return this.doRevoke(uid);
  }
  /** One "transaction" for all items; attester — Licensr; UIDs in request/item order. */
  async multiAttest(requests: MultiAttestRequest[]) {
    assertMultiAttest(requests);
    const txHash = this.tx();
    const items = requests.flatMap(({ schema, items }) => items.map((p) => ({ ...p, schema: schema.toLowerCase() })));
    const uids = items.map((p, i) => {
      const uid = keccak256(concat([txHash, toBeHex(i, 32)]));
      this.store.set(uid, { uid, attester: this.licensrAddress, revocationTime: 0n, ...p });
      return uid;
    });
    return { uids, txHash };
  }
  private doRevoke(uid: string) {
    const a = this.store.get(uid.toLowerCase());
    if (!a || a.revocationTime > 0n) throw new Error('revert');
    a.revocationTime = this.now;
    return { uid, txHash: this.tx() };
  }
  async attestByDelegation(p: AttestParams, attester: string, signature: Signature, deadline: bigint) {
    const nonce = await this.getNonce(attester);
    if (!verifyAttestSignature(this.delegated, attester, attestMessage(p, nonce, deadline), signature)) throw new Error('InvalidSignature');
    this.nonces.set(attester.toLowerCase(), nonce + 1n);
    return this.put(p, attester);
  }
  async prepareAttestation(p: AttestParams, attester: string, signature: Signature, deadline: bigint) {
    const raw = toBeHex(this.prepared.size + 1, 32);
    const txHash = keccak256(raw);
    this.prepared.set(txHash, [p, attester, signature, deadline]);
    return { raw, txHash };
  }
  async advanceAttestation(tx: PreparedAttestation): Promise<AttestationProgress> {
    let previous = this.advanced.get(tx.txHash);
    if (!previous) {
      const prepared = this.prepared.get(tx.txHash);
      if (!prepared) throw new Error('unknown transaction');
      previous = (async () => {
        await this.beforeConfirm;
        if (this.rejectPrepared) return { status: 'failed' };
        return { status: 'confirmed', ...await this.attestByDelegation(...prepared) };
      })();
      this.advanced.set(tx.txHash, previous);
    }
    return previous;
  }
  async revokeByDelegation(schema: string, uid: string, revoker: string, signature: Signature, deadline: bigint) {
    const nonce = await this.getNonce(revoker);
    if (!verifyRevokeSignature(this.delegated, revoker, revokeMessage(schema, uid, nonce, deadline), signature)) throw new Error('InvalidSignature');
    this.nonces.set(revoker.toLowerCase(), nonce + 1n);
    return this.doRevoke(uid);
  }
}

export { ZERO_BYTES32 };
