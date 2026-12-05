import type { Delegated, Signature } from '@ethereum-attestation-service/eas-sdk';
import { ZERO_ADDRESS } from './sdk.js';
import type { SchemaUids } from './config.js';
import type { AttestParams } from './eas.js';
import { manifestDigest, type Manifest } from './manifest.js';
import { canonicalJson, encodeAgent, encodeMaster, reportHash, type Criterion, type Results } from './schemas.js';

/**
 * Builders shared by the API and the issuer script, so that the issuer signs exactly
 * the fields the service sends to EAS (certification-api.md, "Общие правила").
 */

/** Assessment report protocol v1; validated by reportError in report.ts. */
export interface Report {
  assessmentId: string;
  assessmentVersion: string;
  agentId: string;
  codeDigest: string;
  /** passed | failed | insufficient_evidence */
  outcome: string;
  /** Scores per master criterion; the certificate carries exactly these. */
  results: Results;
  /** spend-guard evidence (spend-module.md). */
  spend?: object;
}

export interface MasterFields {
  accreditationUid: string;
  assessmentId: string;
  assessmentVersion: string;
  assessmentHash: string;
  scope: string;
  criteria: Criterion[];
  expiresAt: number;
}

export interface AgentFields {
  masterCertificateUid: string;
  report: Report;
  agentId: string;
  /** Agent manifest v0; the service computes codeDigest from it. */
  manifest: Manifest;
  presentationKey: string;
  results: Results;
  expiresAt: number;
}

export function masterAttestParams(f: MasterFields, uids: SchemaUids): AttestParams {
  return {
    schema: uids.master,
    recipient: ZERO_ADDRESS,
    expirationTime: BigInt(f.expiresAt),
    refUID: f.accreditationUid,
    data: encodeMaster({
      assessmentId: f.assessmentId,
      assessmentVersion: f.assessmentVersion,
      assessmentHash: f.assessmentHash,
      scope: f.scope,
      criteria: canonicalJson(f.criteria),
    }),
  };
}

export function agentAttestParams(f: AgentFields, uids: SchemaUids): AttestParams {
  return {
    schema: uids.agent,
    recipient: f.presentationKey,
    expirationTime: BigInt(f.expiresAt),
    refUID: f.masterCertificateUid,
    data: encodeAgent({ agentId: f.agentId, codeDigest: manifestDigest(f.manifest), reportHash: reportHash(f.report), results: canonicalJson(f.results) }),
  };
}

/** EIP-712 message of a delegated attestation, with fields the service does not take from the request. */
export const attestMessage = (p: AttestParams, nonce: bigint, deadline: bigint) => ({
  ...p,
  revocable: true,
  value: 0n,
  nonce,
  deadline,
});

export const revokeMessage = (schema: string, uid: string, nonce: bigint, deadline: bigint) => ({
  schema,
  uid,
  value: 0n,
  nonce,
  deadline,
});

// The SDK keeps the version-specific EIP-712 types private; read them to verify locally.
export const typesOf = (d: Delegated, key: 'attestType' | 'revokeType') =>
  (d as unknown as Record<string, { primaryType: string; types: Record<string, unknown> }>)[key];

export function verifyAttestSignature(
  d: Delegated,
  attester: string,
  message: ReturnType<typeof attestMessage>,
  signature: Signature,
): boolean {
  const t = typesOf(d, 'attestType');
  try {
    return d.verifyDelegatedAttestationSignature(attester, {
      domain: d.getDomainTypedData(),
      primaryType: t.primaryType,
      types: t.types,
      message,
      signature,
    } as never);
  } catch {
    return false;
  }
}

export function verifyRevokeSignature(
  d: Delegated,
  revoker: string,
  message: ReturnType<typeof revokeMessage>,
  signature: Signature,
): boolean {
  const t = typesOf(d, 'revokeType');
  try {
    return d.verifyDelegatedRevocationSignature(revoker, {
      domain: d.getDomainTypedData(),
      primaryType: t.primaryType,
      types: t.types,
      message,
      signature,
    } as never);
  } catch {
    return false;
  }
}
