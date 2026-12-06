import { publicSiteUrl } from "@/lib/site-url";

export type Programme = {
  id: string;
  name: string;
  template: "x402" | "bloxchain";
  summary: string;
  priceMicros: number | null;
  issuer: { address: string; name: string | null };
  rules: { id: string; title: string }[];
  status: "in_review" | "accredited";
  accreditationUid: string | null;
  accreditationState?: "valid" | "expired" | "revoked" | null;
  masterCertificateUid?: string | null;
  versionId?: string;
  assessmentId?: string;
  assessmentVersion?: string;
  revision?: number;
  criteria?: { key: string; title: string; min: number; max: number }[];
  purpose?: string | null;
  requirements?: string | null;
  acceptsApplications?: boolean;
  scoring?: string;
  publishedAt: string | null;
};

export const applyUrl = "/agents#apply-for-assessment";
export const publicVerifyUrl = `${publicSiteUrl}/verify`;
const versionQuery = (versionId?: string) => versionId === undefined ? "" : `?version=${encodeURIComponent(versionId)}`;
export const programmePath = (id: string, versionId?: string) => `/methodologies/${encodeURIComponent(id)}${versionQuery(versionId)}`;
export const programmeApiPath = (id: string, versionId?: string) => `/public/methodologies/${encodeURIComponent(id)}${versionQuery(versionId)}`;
export const accreditationUrl = (uid: string) => `https://base.easscan.org/attestation/view/${encodeURIComponent(uid)}`;

export function programmeApplication(programme: Programme) {
  if (programme.acceptsApplications && programme.masterCertificateUid) {
    return { href: `/studio/?apply=${encodeURIComponent(programme.masterCertificateUid)}`, label: "Get certified" };
  }
  return { href: applyUrl, label: programme.versionId ? "Ask about assessment" : "Get certified" };
}

const priceFormatter = new Intl.NumberFormat("en", { maximumFractionDigits: 6 });

export function programmePrice(programme: Programme) {
  return programme.priceMicros === null ? null : `${priceFormatter.format(programme.priceMicros / 1_000_000)} USDC`;
}

export function programmeIssuer({ issuer }: Programme) {
  return issuer.name || `${issuer.address.slice(0, 6)}…${issuer.address.slice(-4)}`;
}

export function programmeCategory({ template }: Programme) {
  return template === "x402" ? "x402" : "SpendGuard";
}

const templateRules: Readonly<Record<string, string>> = {
  R1: "Recipient and service",
  R2a: "Per-purchase limit",
  R2b: "Exact price",
  R3: "Session budget",
};

export function programmeRule(rule: Programme["rules"][number]) {
  return templateRules[rule.id] ?? rule.title;
}

export function programmePrompt(programme: Programme) {
  return [
    `Help me apply for ${programme.name} from ${programme.issuer.name || programme.issuer.address}.`,
    "My total budget (assessment and any session costs): ____ USDC.",
    "",
    `Read the programme record at ${publicSiteUrl}${programmeApiPath(programme.id, programme.versionId)}.`,
    `Use the assessment instructions from the issuer or from ${publicSiteUrl}${programmeApplication(programme).href}. If an assessment endpoint or its instructions are unavailable, report what is missing.`,
    "",
    "Confirm the total price, network and recipient with me before paying. If my budget is blank, ask me to fill it in. Keep total costs within that budget and proceed only after I approve the terms.",
    "",
    `If a certificate is issued, verify the exact record at ${publicSiteUrl}/certificates/{uid}/verify using the issued UID. Return the UID and verification link. Otherwise report the outcome and what blocked issuance.`,
  ].join("\n");
}
