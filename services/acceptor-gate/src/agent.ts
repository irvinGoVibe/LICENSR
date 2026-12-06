// Agent side: signs each request with the certificate holder key and pays x402 invoices.
import { randomBytes } from "node:crypto";
import type { Hex, LocalAccount } from "viem";
import { BASE_CHAIN_ID } from "./gate";
import { CERT_HEADER, REQUIRED, contentDigest, keyidFor, serializeParams, signatureBase } from "./signature";
import { type PaymentPayload, type PaymentRequired, TRANSFER_TYPES, domainFor, fromB64, messageOf, toB64 } from "./x402";

export type Presenter = { account: LocalAccount; certificateUid: string; chainId?: number };

/** Builds the headers of a signed presentation (presentation-signatures.md#запрос-агента). */
export async function presentationHeaders(
  p: Presenter, method: string, url: string, body?: Uint8Array, extra: Record<string, string> = {},
): Promise<Headers> {
  const u = new URL(url);
  const headers = new Headers(extra);
  headers.set(CERT_HEADER, p.certificateUid);
  const components: string[] = [...REQUIRED];
  if (body && body.length) {
    headers.set("content-digest", contentDigest(body));
    components.push("content-digest");
  }
  const params = {
    components,
    created: Math.floor(Date.now() / 1000),
    nonce: randomBytes(12).toString("base64url"),
    keyid: keyidFor(p.chainId ?? BASE_CHAIN_ID, p.account.address),
  };
  const raw = serializeParams(params);
  const base = signatureBase({ method, url: u, headers }, { components, raw });
  if (!base) throw new Error("cannot build signature base");
  const sig = await p.account.signMessage({ message: base });
  headers.set("signature-input", `licensr=${raw}`);
  headers.set("signature", `licensr=:${Buffer.from(sig.slice(2), "hex").toString("base64")}:`);
  return headers;
}

export async function signedGet(p: Presenter, url: string, extra: Record<string, string> = {}): Promise<Response> {
  return fetch(url, { headers: await presentationHeaders(p, "GET", url, undefined, extra) });
}

/** Signed GET; on 402 signs an EIP-3009 authorization with `payer` and repeats the signed request. */
export async function getAndPay(p: Presenter, url: string, payer: LocalAccount = p.account) {
  const first = await signedGet(p, url);
  if (first.status !== 402) return { first, paid: null as Response | null };
  const header = first.headers.get("payment-required");
  if (!header) return { first, paid: null };
  const required = fromB64<PaymentRequired>(header);
  const accepted = required.accepts[0];
  const t = Math.floor(Date.now() / 1000);
  const authorization = {
    from: payer.address, to: accepted.payTo, value: accepted.amount,
    validAfter: String(t - 5), validBefore: String(t + accepted.maxTimeoutSeconds),
    nonce: `0x${randomBytes(32).toString("hex")}` as Hex,
  };
  const signature = await payer.signTypedData({
    domain: domainFor(accepted), types: TRANSFER_TYPES, primaryType: "TransferWithAuthorization", message: messageOf(authorization),
  });
  const payment: PaymentPayload = { x402Version: 2, accepted, payload: { signature, authorization } };
  const paid = await signedGet(p, url, { "payment-signature": toB64(payment) });
  return { first, paid };
}
