import { Signature, verifyTypedData, type BaseWallet } from 'ethers';
import { BASE } from './config.js';

/**
 * Holder consent (STORY-0002): the presentation key owner signs EIP-712 HolderConsent for one
 * certificate. Checked on POST /agent-certificates, never stored.
 */
export interface HolderConsent {
  masterCertificateUid: string;
  agentId: string;
  codeDigest: string;
  issuer: string;
  /** Unix seconds; consent is valid until then. */
  deadline: number;
}

export const HOLDER_CONSENT_DOMAIN = { name: 'Licensr', version: '0', chainId: BASE.chainId };
export const HOLDER_CONSENT_TYPES = {
  HolderConsent: [
    { name: 'masterCertificateUid', type: 'bytes32' },
    { name: 'agentId', type: 'string' },
    { name: 'codeDigest', type: 'bytes32' },
    { name: 'issuer', type: 'address' },
    { name: 'deadline', type: 'uint64' },
  ],
};

/** Returns the request fields `holderSignature` and `holderDeadline`. */
export async function signHolderConsent(holder: BaseWallet, c: HolderConsent) {
  const s = Signature.from(await holder.signTypedData(HOLDER_CONSENT_DOMAIN, HOLDER_CONSENT_TYPES, c));
  return { holderSignature: { v: s.v, r: s.r, s: s.s }, holderDeadline: c.deadline };
}

/** Address that signed the consent, or null if the signature is malformed. */
export function holderConsentSigner(c: HolderConsent, sig: { v: number; r: string; s: string }): string | null {
  try {
    return verifyTypedData(HOLDER_CONSENT_DOMAIN, HOLDER_CONSENT_TYPES, c, sig);
  } catch {
    return null;
  }
}
