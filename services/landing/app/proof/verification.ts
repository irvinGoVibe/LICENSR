export const statusLabels = {
  valid: "Valid",
  expired: "Expired",
  revoked: "Revoked",
  out_of_scope: "Out of scope",
  invalid_chain: "Invalid chain",
} as const;

type VerificationStatus = keyof typeof statusLabels;

export interface ProofCheckpoint {
  status: VerificationStatus;
  checkedAt: string;
  chainExpiresAt: string | null;
  manifestMatches: boolean | null;
  reason: string | null;
}

interface VerificationResponse {
  status?: unknown;
  reason?: unknown;
  chain?: Record<"accreditation" | "master" | "agent", { uid?: string; expiresAt?: unknown } | null>;
  agent?: { codeDigest?: string; manifestMatches?: unknown };
}

export function readProofCheckpoint(value: unknown, uid: string, digest: string, checkedAt: string): ProofCheckpoint {
  const response = value as VerificationResponse | null;
  const status = response?.status;

  if (
    typeof status !== "string" || !Object.hasOwn(statusLabels, status) ||
    response?.chain?.agent?.uid?.toLowerCase() !== uid.toLowerCase() ||
    response?.agent?.codeDigest?.toLowerCase() !== digest.toLowerCase()
  ) {
    throw new Error("Unexpected certificate verification response");
  }

  const expirations = [response.chain.accreditation?.expiresAt, response.chain.master?.expiresAt, response.chain.agent?.expiresAt];
  const knownExpirations = expirations.filter((time): time is number => typeof time === "number" && time > 0);
  if (status === "valid" && expirations.some(time => typeof time !== "number" || !Number.isSafeInteger(time) || time < 0)) {
    throw new Error("Certificate verification response omits an expiry field");
  }

  return {
    status: status as VerificationStatus,
    checkedAt,
    chainExpiresAt: knownExpirations.length ? new Date(Math.min(...knownExpirations) * 1000).toISOString() : null,
    manifestMatches: typeof response.agent.manifestMatches === "boolean" ? response.agent.manifestMatches : null,
    reason: typeof response.reason === "string" ? response.reason : null,
  };
}
