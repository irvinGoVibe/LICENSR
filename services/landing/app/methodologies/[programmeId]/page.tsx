import type { Metadata } from "next";
import { certificate } from "@/content/proof";
import { publicSiteUrl } from "@/lib/site-url";
import { ProgrammeDetail } from "./ProgrammeDetail";

export const metadata: Metadata = { title: "Programme details | Licensr" };

export default async function ProgrammePage({ params, searchParams }: {
  params: Promise<{ programmeId: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const [{ programmeId }, { version }] = await Promise.all([params, searchParams]);
  const versionId = Array.isArray(version) ? "" : version;
  return <ProgrammeDetail key={`${programmeId}/${versionId ?? "current"}`} id={programmeId}
    versionId={versionId} sampleUrl={new URL(certificate.checkAgainUrl, publicSiteUrl).href} />;
}
