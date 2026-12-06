import {
  loadAx1CatalogueProgramme, programmeHeaders, programmeOptions, programmeResponseError,
} from "@/lib/public-catalogue";

function notFound() {
  return programmeResponseError(404, "not_found", "Published methodology not found");
}

export async function GET(request: Request) {
  const versions = new URL(request.url).searchParams.getAll("version");
  if (versions.length && (versions.length !== 1 || !/^0x[0-9a-f]{64}$/i.test(versions[0]))) return notFound();

  try {
    const programme = await loadAx1CatalogueProgramme(versions[0]?.toLowerCase());
    return programme ? Response.json(programme, { headers: programmeHeaders }) : notFound();
  } catch {
    return programmeResponseError(502, "programme_unavailable", "Could not verify this programme.");
  }
}

export const OPTIONS = programmeOptions;
