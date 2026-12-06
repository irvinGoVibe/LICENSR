// Signed certificate presentation: RFC 9421 HTTP Message Signatures with an Ethereum key.
// Contract: internal/wiki/architecture/contracts/presentation-signatures.md (DOC-0008, v0).
// Signing algorithm (pilot assumption, ERC-8128 is still a draft): EIP-191 personal_sign
// over the RFC 9421 signature base; the 65-byte signature travels as an sf-binary.
import { createHash } from "node:crypto";
import { type Address, type Hex, getAddress, isAddress, recoverMessageAddress } from "viem";

export const LABEL = "licensr";
export const CERT_HEADER = "licensr-certificate";
export const DERIVED = ["@method", "@authority", "@request-target"] as const;
export const REQUIRED = [...DERIVED, CERT_HEADER] as const;
export const NONCE_MIN = 16;

export type SignatureParams = {
  components: string[];
  created: number;
  nonce: string;
  keyid: string;
  /** Exact `@signature-params` value as sent in Signature-Input. */
  raw: string;
};

/** RFC 9530 Content-Digest with sha-256. */
export function contentDigest(body: Uint8Array): string {
  return `sha-256=:${createHash("sha256").update(body).digest("base64")}:`;
}

export function keyidFor(chainId: number, address: Address): string {
  return `erc8128:${chainId}:${getAddress(address)}`;
}

export function parseKeyid(keyid: string): { chainId: number; address: Address } | null {
  const m = /^erc8128:(\d+):(0x[0-9a-fA-F]{40})$/.exec(keyid);
  if (!m || !isAddress(m[2])) return null;
  return { chainId: Number(m[1]), address: getAddress(m[2]) };
}

export function serializeParams(p: Omit<SignatureParams, "raw">): string {
  const list = p.components.map((c) => `"${c}"`).join(" ");
  return `(${list});created=${p.created};nonce="${p.nonce}";keyid="${p.keyid}"`;
}

const MEMBER = /(?:^|,)\s*licensr=(\(([^)]*)\)((?:;[a-z]+=(?:"[^"\\]*"|\d+))*))/;
const TOKEN = /^"([a-z0-9@\-]+)"$/;

/** Parses the `licensr` member of Signature-Input. Null when absent or malformed. */
export function parseSignatureInput(header: string | null): SignatureParams | null {
  if (!header) return null;
  const m = MEMBER.exec(header);
  if (!m) return null;
  const items = m[2].trim() === "" ? [] : m[2].trim().split(/\s+/);
  const components: string[] = [];
  for (const item of items) {
    const t = TOKEN.exec(item);
    if (!t || components.includes(t[1])) return null;
    components.push(t[1]);
  }
  const params = new Map<string, string>();
  for (const p of m[3].split(";").slice(1)) {
    const eq = p.indexOf("=");
    const key = p.slice(0, eq);
    if (params.has(key)) return null;
    params.set(key, p.slice(eq + 1).replace(/^"|"$/g, ""));
  }
  const created = Number(params.get("created"));
  const nonce = params.get("nonce");
  const keyid = params.get("keyid");
  if (!Number.isSafeInteger(created) || !nonce || !keyid) return null;
  return { components, created, nonce, keyid, raw: m[1] };
}

/** Reads the `licensr` member of the Signature header (sf-binary). */
export function parseSignature(header: string | null): Hex | null {
  if (!header) return null;
  const m = /(?:^|,)\s*licensr=:([A-Za-z0-9+/=]+):/.exec(header);
  if (!m) return null;
  const bytes = Buffer.from(m[1], "base64");
  return bytes.length === 65 ? (`0x${bytes.toString("hex")}` as Hex) : null;
}

export type RequestParts = { method: string; url: URL; headers: Headers };

function componentValue(c: string, r: RequestParts): string | null {
  switch (c) {
    case "@method":
      return r.method.toUpperCase();
    case "@authority":
      return r.url.host.toLowerCase();
    case "@request-target":
      return r.url.pathname + r.url.search;
    default:
      return c.startsWith("@") ? null : r.headers.get(c)?.trim() ?? null;
  }
}

/** RFC 9421 §2.5 signature base. Null if a covered component is missing from the request. */
export function signatureBase(r: RequestParts, p: Pick<SignatureParams, "components" | "raw">): string | null {
  const lines: string[] = [];
  for (const c of p.components) {
    const v = componentValue(c, r);
    if (v === null) return null;
    lines.push(`"${c}": ${v}`);
  }
  lines.push(`"@signature-params": ${p.raw}`);
  return lines.join("\n");
}

export async function recoverPresenter(base: string, signature: Hex): Promise<Address | null> {
  try {
    return await recoverMessageAddress({ message: base, signature });
  } catch {
    return null;
  }
}
