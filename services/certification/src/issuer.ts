import type { Delegated } from '@ethereum-attestation-service/eas-sdk';
import type { BaseWallet } from 'ethers';
import type { SchemaUids } from './config.js';
import {
  agentAttestParams,
  attestMessage,
  masterAttestParams,
  revokeMessage,
  type AgentFields,
  type MasterFields,
} from './requests.js';

/**
 * Issuer-side EIP-712 signing (runs with the issuer key, outside the service).
 * Produces request bodies for POST /master-certificates, /agent-certificates, /revocations.
 * `nonce` = EAS.getNonce(issuer) at signing time.
 */
export interface SignCtx {
  delegated: Delegated;
  wallet: BaseWallet;
  nonce: bigint;
  /** Unix seconds; signature is valid until then. */
  deadline: number;
  schemaUids: SchemaUids;
}

const sigJson = (s: { v: number; r: string; s: string }) => ({ v: s.v, r: s.r, s: s.s });

export async function signMaster(ctx: SignCtx, f: MasterFields) {
  const p = masterAttestParams(f, ctx.schemaUids);
  const res = await ctx.delegated.signDelegatedAttestation(attestMessage(p, ctx.nonce, BigInt(ctx.deadline)), ctx.wallet);
  return { ...f, issuer: ctx.wallet.address, signature: sigJson(res.signature), deadline: ctx.deadline };
}

export async function signAgent(ctx: SignCtx, f: AgentFields) {
  const p = agentAttestParams(f, ctx.schemaUids);
  const res = await ctx.delegated.signDelegatedAttestation(attestMessage(p, ctx.nonce, BigInt(ctx.deadline)), ctx.wallet);
  return { ...f, issuer: ctx.wallet.address, signature: sigJson(res.signature), deadline: ctx.deadline };
}

/** `schema` = schema UID of the certificate being revoked (master or agent). */
export async function signRevocation(ctx: SignCtx, schema: string, uid: string) {
  const res = await ctx.delegated.signDelegatedRevocation(revokeMessage(schema, uid, ctx.nonce, BigInt(ctx.deadline)), ctx.wallet);
  return { uid, issuer: ctx.wallet.address, signature: sigJson(res.signature), deadline: ctx.deadline };
}
