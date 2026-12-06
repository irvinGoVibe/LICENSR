// Acceptor gate: admits a request only after the eight checks of
// presentation-signatures.md#проверка-у-акцептора, in order; the first failure stops.
// For a paid x402 API the gate runs before the 402 answer.
import { type Address, getAddress, isAddress } from "viem";
import {
  CERT_HEADER, NONCE_MIN, REQUIRED, contentDigest, parseKeyid, parseSignature, parseSignatureInput,
  recoverPresenter, signatureBase,
} from "./signature";
import { type CertificateCheck, VerificationUnavailable, type Verifier } from "./verifier";

export const FRESHNESS_SEC = 300;
export const FUTURE_SKEW_SEC = 30;
export const BASE_CHAIN_ID = 8453;

/** Acceptor policy (FEAT-0004/check-applicability). Empty lists mean "any valid Licensr certificate". */
export type Policy = {
  trustedIssuers?: string[];
  trustedMasters?: string[];
  scope?: string;
  minResults?: Record<string, number>;
};

export type Denial = {
  ok: false;
  status: 401 | 403 | 503;
  code: string;
  reason: string;
  /** Seconds, only for 503. */
  retryAfter?: number;
};

export type Admission = {
  ok: true;
  certificateUid: string;
  presenter: Address;
  certificate: CertificateCheck;
};

export type GateOptions = {
  verifier: Verifier;
  policy?: Policy;
  chainId?: number;
  now?: () => number; // unix seconds
};

export type Gate = {
  check(request: Request, body?: Uint8Array): Promise<Admission | Denial>;
  /** What the acceptor requires; sent with every denial (FEAT-0004/published-requirements, pilot format). */
  requirements(): Record<string, unknown>;
};

const UID = /^0x[0-9a-fA-F]{64}$/;
const lower = (xs?: string[]) => (xs ?? []).map((x) => x.toLowerCase());

export function createGate(opts: GateOptions): Gate {
  const policy = opts.policy ?? {};
  const chainId = opts.chainId ?? BASE_CHAIN_ID;
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const seen = new Map<string, number>(); // keyid + nonce -> expiry (unix seconds)
  const issuers = lower(policy.trustedIssuers);
  const masters = lower(policy.trustedMasters);

  const deny = (status: Denial["status"], code: string, reason: string, retryAfter?: number): Denial =>
    ({ ok: false, status, code, reason, ...(retryAfter ? { retryAfter } : {}) });

  function remembered(key: string, t: number): boolean {
    for (const [k, exp] of seen) if (exp <= t) seen.delete(k);
    return seen.has(key);
  }

  async function check(request: Request, body?: Uint8Array): Promise<Admission | Denial> {
    const url = new URL(request.url);
    const headers = request.headers;
    // 1. Headers present, covered components and parameters complete.
    const uid = headers.get(CERT_HEADER)?.trim() ?? "";
    const params = parseSignatureInput(headers.get("signature-input"));
    const signature = parseSignature(headers.get("signature"));
    if (!uid || !params || !signature)
      return deny(401, "signature_missing", "Licensr-Certificate, Signature-Input and Signature with label licensr are required");
    if (!UID.test(uid)) return deny(401, "signature_missing", "Licensr-Certificate must be a 32-byte hex UID");
    // The body is read only after the headers pass, so an unsigned request cannot hold the gate.
    const bytes = body ?? new Uint8Array(await request.clone().arrayBuffer());
    const needed = bytes.length > 0 || headers.has("content-digest") ? [...REQUIRED, "content-digest"] : [...REQUIRED];
    const missing = needed.filter((c) => !params.components.includes(c));
    if (missing.length) return deny(401, "signature_missing", `signature does not cover ${missing.join(", ")}`);
    const key = parseKeyid(params.keyid);
    if (!key || key.chainId !== chainId) return deny(401, "signature_missing", `keyid must be erc8128:${chainId}:<address>`);
    if (params.nonce.length < NONCE_MIN) return deny(401, "signature_missing", `nonce must be at least ${NONCE_MIN} characters`);

    // 2. Content-Digest matches the body.
    if (needed.includes("content-digest") && headers.get("content-digest")?.trim() !== contentDigest(bytes))
      return deny(401, "digest_mismatch", "Content-Digest does not match the body");

    // 3. Fresh.
    const t = now();
    if (params.created < t - FRESHNESS_SEC || params.created > t + FUTURE_SKEW_SEC)
      return deny(401, "signature_expired", `created must be within the last ${FRESHNESS_SEC} s`);

    // 4. Not a replay.
    // The pair is reserved synchronously, before any await, so parallel copies of one request cannot all pass.
    const replayKey = `${params.keyid.toLowerCase()} ${params.nonce}`;
    if (remembered(replayKey, t)) return deny(401, "replayed", "this keyid and nonce were already used");
    seen.set(replayKey, params.created + FRESHNESS_SEC + FUTURE_SKEW_SEC);

    // 5. Signature recovers to the keyid address. A bad signature releases the reserved pair.
    const base = signatureBase({ method: request.method, url, headers }, params);
    const presenter = base && (await recoverPresenter(base, signature));
    if (!presenter || presenter !== key.address) {
      seen.delete(replayKey);
      return deny(401, "signature_invalid", "signature does not match keyid");
    }

    // 6. Certificate chain is valid (Licensr API or EAS).
    let cert: CertificateCheck | null;
    try {
      cert = await opts.verifier(uid, policy.scope);
    } catch (e) {
      if (e instanceof VerificationUnavailable) return deny(503, "verification_unavailable", e.message, 30);
      throw e;
    }
    if (!cert) return deny(403, "invalid_chain", "no agent certificate with this UID");
    if (cert.status !== "valid") return deny(403, cert.status, cert.reason ?? `certificate is ${cert.status}`);

    // 7. The certificate belongs to the signer.
    const holder = cert.agent.presentationKey;
    if (!isAddress(holder) || getAddress(holder) !== presenter)
      return deny(403, "key_mismatch", "request is signed by a key other than the certificate holder");

    // 8. Acceptor policy.
    const reason = policyFailure(cert);
    if (reason) return deny(403, "policy_denied", reason);

    return { ok: true, certificateUid: uid.toLowerCase(), presenter, certificate: cert };
  }

  function policyFailure(cert: CertificateCheck): string | null {
    if (issuers.length && !issuers.includes((cert.issuer ?? "").toLowerCase())) return "issuer is not trusted by this acceptor";
    if (masters.length && !masters.includes((cert.chain.master?.uid ?? "").toLowerCase()))
      return "Master Certificate is not trusted by this acceptor";
    for (const [k, min] of Object.entries(policy.minResults ?? {})) {
      const v = cert.agent.results?.[k];
      if (typeof v !== "number" || v < min) return `result ${k} is below ${min}`;
    }
    return null;
  }

  return {
    check,
    requirements: () => ({
      certificateHeader: "Licensr-Certificate",
      signature: `RFC 9421, label licensr, keyid erc8128:${chainId}:<address>`,
      trustedIssuers: policy.trustedIssuers ?? [],
      trustedMasters: policy.trustedMasters ?? [],
      scope: policy.scope ?? null,
      minResults: policy.minResults ?? {},
    }),
  };
}

export function denialResponse(d: Denial, requirements: Record<string, unknown>): Response {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (d.retryAfter) headers["retry-after"] = String(d.retryAfter);
  return new Response(JSON.stringify({ error: { code: d.code, message: d.reason }, requirements }), { status: d.status, headers });
}
