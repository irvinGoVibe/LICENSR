import { Signature, verifyTypedData, type BaseWallet } from 'ethers';
import { BASE } from './config.js';

/**
 * Holder consent (STORY-0005) covers issuance and public disclosure of the manifest digest.
 */
export interface HolderConsent {
  masterCertificateUid: string;
  agentId: string;
  codeDigest: string;
  issuer: string;
  /** Unix seconds; consent is valid until then. */
  deadline: number;
}

export const HOLDER_CONSENT_DOMAIN = { name: 'Licensr', version: '1', chainId: BASE.chainId };
export const HOLDER_CONSENT_TYPES = {
  HolderConsent: [
    { name: 'masterCertificateUid', type: 'bytes32' },
    { name: 'agentId', type: 'string' },
    { name: 'codeDigest', type: 'bytes32' },
    { name: 'issuer', type: 'address' },
    { name: 'publishManifest', type: 'bool' },
    { name: 'deadline', type: 'uint64' },
  ],
};

/** Returns the request fields `holderSignature` and `holderDeadline`. */
export async function signHolderConsent(holder: BaseWallet, c: HolderConsent) {
  const s = Signature.from(await holder.signTypedData(HOLDER_CONSENT_DOMAIN, HOLDER_CONSENT_TYPES, { ...c, publishManifest: true }));
  return { holderSignature: { v: s.v, r: s.r, s: s.s }, holderDeadline: c.deadline };
}

/** Address that signed the consent, or null if the signature is malformed. */
export function holderConsentSigner(c: HolderConsent, sig: { v: number; r: string; s: string }): string | null {
  try {
    return verifyTypedData(HOLDER_CONSENT_DOMAIN, HOLDER_CONSENT_TYPES, { ...c, publishManifest: true }, sig);
  } catch {
    return null;
  }
}
