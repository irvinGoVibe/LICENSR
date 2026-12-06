const site = "https://licensr.evallens.io";
const issuerPath = "/names/ax1.licensr.eth/issuer";
const bytes32 = /^0x[0-9a-f]{64}$/i;

export const AX1_PROGRAMME = {
  id: "ax1-q-verdict-public-x402",
  version: "1.0",
  title: "AX1 Public Q-Verdict x402",
  description: "Verifies that an agent can pay for public AX1 requests on Base and receive the corresponding verdicts.",
  masterUid: "0x34cbef480e91099ce7177cb45010f50567cd10711cab1bb508b4491289764654",
  issuerName: "ax1.licensr.eth",
  issuerUrl: site + issuerPath,
} as const;

interface PublicCertificate {
  uid: string;
  tokenId: string;
  status: string;
}

interface PublicMaster {
  uid: string;
  status: string;
  programme?: {
    assessmentId: string;
    assessmentVersion: string;
    interface?: string;
    scoring: string;
    criteria: { key: string; title: string; min: number; max: number }[];
    checks: { key: string; pass: string }[];
  };
  certificates: PublicCertificate[];
}

export function selectAx1Programme(profile: { masterCertificates?: PublicMaster[] }) {
  const master = profile.masterCertificates?.find(item => item.uid.toLowerCase() === AX1_PROGRAMME.masterUid);
  const programme = master?.programme;
  if (!master || programme?.assessmentId !== AX1_PROGRAMME.id || programme.assessmentVersion !== AX1_PROGRAMME.version) {
    throw new Error("Verify could not confirm the published programme for this Master Certificate.");
  }
  return { ...master, programme, certificates: master.certificates.filter(item => bytes32.test(item.uid)) };
}

export async function loadAx1Programme(signal: AbortSignal) {
  const source = new URL(issuerPath, window.location.origin);
  const response = await fetch(source, { credentials: "omit", cache: "no-store", signal });
  if (!response.ok) throw new Error("The published programme is unavailable from Verify.");
  return selectAx1Programme(await response.json());
}

export const verifyCertificateUrl = (uid: string) => `${site}/certificates/${encodeURIComponent(uid)}/verify`;
