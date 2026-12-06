// Minimal x402 v2 ("exact", EIP-3009) used by the demo acceptor and the demo agent.
// Same shapes as services/agent-check/src/x402.ts; copied to keep the services independent.
import { type Address, type Hex, recoverTypedDataAddress } from "viem";

export type PaymentRequirements = {
  scheme: "exact";
  network: string;
  amount: string;
  asset: Address;
  payTo: Address;
  maxTimeoutSeconds: number;
  extra: { name: string; version: string };
};

export type PaymentRequired = {
  x402Version: 2;
  error?: string;
  resource: { url: string; description: string; mimeType: string };
  accepts: PaymentRequirements[];
};

export type Authorization = { from: Address; to: Address; value: string; validAfter: string; validBefore: string; nonce: Hex };

export type PaymentPayload = {
  x402Version: 2;
  accepted: PaymentRequirements;
  payload: { signature: Hex; authorization: Authorization };
};

export const TRANSFER_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export const toB64 = (v: unknown) => Buffer.from(JSON.stringify(v), "utf8").toString("base64");
export const fromB64 = <T>(v: string): T => JSON.parse(Buffer.from(v, "base64").toString("utf8")) as T;

export function chainIdOf(network: string): number {
  const m = /^eip155:(\d+)$/.exec(network);
  if (!m) throw new Error(`unsupported network ${network}`);
  return Number(m[1]);
}

export function domainFor(req: PaymentRequirements) {
  return { name: req.extra.name, version: req.extra.version, chainId: chainIdOf(req.network), verifyingContract: req.asset };
}

export function messageOf(a: Authorization) {
  return {
    from: a.from, to: a.to, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce,
  };
}

/** Recovers the payer of an EIP-3009 authorization under the acceptor's own payment terms. */
export async function recoverPayer(p: PaymentPayload, terms: PaymentRequirements): Promise<Address | null> {
  try {
    return await recoverTypedDataAddress({
      domain: domainFor(terms),
      types: TRANSFER_TYPES,
      primaryType: "TransferWithAuthorization",
      message: messageOf(p.payload.authorization),
      signature: p.payload.signature,
    });
  } catch {
    return null;
  }
}
