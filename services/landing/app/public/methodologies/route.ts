import type { Programme } from "@/app/methodologies/programme";
import {
  loadAx1CatalogueProgramme, programmeHeaders, programmeOptions, programmeResponseError,
} from "@/lib/public-catalogue";
import { studioOrigin } from "@/lib/studio-origin";

export async function GET(request: Request) {
  const workspaceUrl = new URL("/public/methodologies", studioOrigin);
  workspaceUrl.search = new URL(request.url).search;

  try {
    const [response, ax1] = await Promise.all([
      fetch(workspaceUrl, { cache: "no-store", signal: AbortSignal.timeout(8000) }),
      loadAx1CatalogueProgramme().catch(() => undefined),
    ]);
    if (!response.ok) throw new Error("Could not load published Studio programmes.");
    const catalogue: { items: Programme[] } = await response.json();
    if (!Array.isArray(catalogue.items)) throw new Error("Invalid Studio catalogue.");

    const alreadyPublished = ax1 && catalogue.items.some(item =>
      item.id === ax1.id || item.masterCertificateUid?.toLowerCase() === ax1.versionId,
    );
    const items = ax1 && !alreadyPublished ? [ax1, ...catalogue.items] : catalogue.items;
    const headers = ax1 === undefined ? { ...programmeHeaders, "Cache-Control": "no-store" } : programmeHeaders;
    return Response.json({ ...catalogue, items }, { headers });
  } catch {
    return programmeResponseError(502, "catalogue_unavailable", "Could not load published programmes.");
  }
}

export const OPTIONS = programmeOptions;
