// Client for the public certificate check: GET /certificates/:uid/verify (certification-api.md).

export type CertificateStatus = "valid" | "expired" | "revoked" | "out_of_scope" | "invalid_chain";

/** The fields of the /verify answer the gate relies on. */
export type CertificateCheck = {
  status: CertificateStatus;
  failedLink: string | null;
  reason: string | null;
  issuer: string | null;
  scope: string | null;
  agent: { agentId: string | null; presentationKey: string; results: Record<string, number> | null };
  chain: { master: { uid: string } | null; agent: { uid: string } | null };
};

/** `null`: no agent certificate with this UID. Throws VerificationUnavailable when the answer cannot be obtained. */
export type Verifier = (uid: string, scope?: string) => Promise<CertificateCheck | null>;

export class VerificationUnavailable extends Error {}

export const DEFAULT_LICENSR_API = "https://licensr.evallens.io";

export function httpVerifier(base = DEFAULT_LICENSR_API, timeoutMs = 5000, fetchImpl: typeof fetch = fetch): Verifier {
  const root = base.replace(/\/+$/, "");
  return async (uid, scope) => {
    const url = `${root}/certificates/${uid}/verify${scope ? `?scope=${encodeURIComponent(scope)}` : ""}`;
    let res: Response;
    try {
      res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
    } catch (e) {
      throw new VerificationUnavailable(`Licensr API unreachable: ${(e as Error).message}`);
    }
    if (res.status === 404) return null;
    if (!res.ok) throw new VerificationUnavailable(`Licensr API answered ${res.status}`);
    const body = (await res.json().catch(() => null)) as CertificateCheck | null;
    if (!body || typeof body.status !== "string" || typeof body.agent?.presentationKey !== "string")
      throw new VerificationUnavailable("Licensr API answer has an unexpected shape");
    return body;
  };
}
