import type { Programme } from "@/app/methodologies/programme";
import { proofCase } from "@/content/proof";
import { publicSiteUrl } from "./site-url";
import { studioOrigin } from "./studio-origin";

export const programmeHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "public, max-age=30",
};

export function programmeResponseError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, {
    status,
    headers: { ...programmeHeaders, "Cache-Control": "no-store" },
  });
}

export function programmeOptions() {
  return new Response(null, { status: 204, headers: programmeHeaders });
}

export const ax1CatalogueProgramme = proofCase.programme;

interface IssuerProfile {
  name: string;
  issuer: string;
  masterCertificates: {
    uid: string;
    status: string;
    accreditationUid: string;
    programme?: {
      assessmentId: string;
      assessmentVersion: string;
      title: string;
      scope: string;
      criteria: NonNullable<Programme["criteria"]>;
      checks: { key: string; pass: string }[];
      scoring: string;
    };
  }[];
}

export async function loadAx1CatalogueProgramme(): Promise<Programme | null> {
  const endpoint = new URL(`/names/${proofCase.issuer}/issuer`, publicSiteUrl);
  const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not load the AX1 issuer profile.");

  const profile: IssuerProfile = await response.json();
  const expected = ax1CatalogueProgramme;
  const master = profile.masterCertificates.find(record => record.uid.toLowerCase() === expected.masterUid);
  const programme = master?.programme;
  if (profile.name !== proofCase.issuer || master?.status !== "valid" ||
      master.accreditationUid.toLowerCase() !== expected.accreditationUid ||
      programme?.assessmentId !== expected.id || programme.assessmentVersion !== expected.version ||
      programme.scope !== expected.scope) return null;

  const intakeUrl = new URL(`/studio/projects/intake/${expected.masterUid}/status`, studioOrigin);
  const intake = await fetch(intakeUrl, { cache: "no-store", signal: AbortSignal.timeout(3000) })
    .then(response => response.ok ? response.json() : null, () => null)
    .catch(() => null);

  return {
    id: programme.assessmentId,
    versionId: expected.masterUid,
    name: programme.title,
    template: "x402",
    summary: expected.summary,
    priceMicros: null,
    issuer: { address: profile.issuer, name: profile.name },
    rules: programme.checks.map(check => ({ id: check.key, title: check.pass })),
    status: "accredited",
    accreditationUid: master.accreditationUid,
    accreditationState: "valid",
    masterCertificateUid: master.uid,
    assessmentId: programme.assessmentId,
    assessmentVersion: programme.assessmentVersion,
    criteria: programme.criteria,
    scoring: programme.scoring,
    acceptsApplications: intake?.acceptsApplications === true,
    publishedAt: null,
  };
}
