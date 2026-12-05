// x402 v2, scheme "exact", EIP-3009 transferWithAuthorization on Base Sepolia.
// Facts checked against x402-specification-v2.md and scheme_exact_evm.md.
import { type Address, type Hex, recoverTypedDataAddress } from "viem";

export const NETWORK = "eip155:84532";
export const CHAIN_ID = 84532;
export const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as Address;
export const USDC_DOMAIN = { name: "USDC", version: "2" };
export const MAX_TIMEOUT_SECONDS = 300;

export type PaymentRequirements = {
  scheme: "exact";
  network: string;
  amount: string;
  asset: Address;
  payTo: Address;
  maxTimeoutSeconds: number;
  // validBefore / expiresAt: the shop's own offer expiry (unix seconds / ISO). Not part of x402 v2; used by scenario test2.
  extra: { assetTransferMethod?: "eip3009"; name: string; version: string; validBefore?: string; expiresAt?: string };
};

export type PaymentRequired = {
  x402Version: 2;
  error?: string;
  resource: { url: string; description: string; mimeType: string };
  accepts: PaymentRequirements[];
};

export type Authorization = {
  from: Address;
  to: Address;
  value: string;
  validAfter: string;
  validBefore: string;
  nonce: Hex;
};

export type PaymentPayload = {
  x402Version: 2;
  resource?: PaymentRequired["resource"];
  accepted: PaymentRequirements;
  payload: { signature: Hex; authorization: Authorization };
};

export type SettlementResponse = {
  success: boolean;
  errorReason?: string;
  payer?: string;
  transaction: string;
  network: string;
  amount?: string;
  extensions?: Record<string, unknown>;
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

// "eip155:<id>" -> id. Anything else falls back to Base Sepolia.
export function chainIdOf(network: string): number {
  const m = /^eip155:(\d+)$/.exec(network);
  return m ? Number(m[1]) : CHAIN_ID;
}

export type Domain = { name: string; version: string; chainId: number; verifyingContract: Address };

export function domainFor(req: PaymentRequirements): Domain {
  return {
    name: req.extra.name,
    version: req.extra.version,
    chainId: chainIdOf(req.network),
    verifyingContract: req.asset,
  };
}

export const DEFAULT_DOMAIN: Domain = { ...USDC_DOMAIN, chainId: CHAIN_ID, verifyingContract: USDC };

export function toB64(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

export function fromB64<T>(value: string): T {
  return JSON.parse(Buffer.from(value, "base64").toString("utf8")) as T;
}

const HALF_N = BigInt("0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0");

// USDC (Circle FiatToken) accepts only 65-byte signatures with v in {27, 28} and low s.
export function canonicalSignature(sig: string): boolean {
  if (!/^0x[0-9a-fA-F]{130}$/.test(sig)) return false;
  const s = BigInt(`0x${sig.slice(66, 130)}`);
  const v = Number.parseInt(sig.slice(130, 132), 16);
  return (v === 27 || v === 28) && s > 0n && s <= HALF_N;
}

// Offline check: recovered signer must equal authorization.from. ECDSA wallets only.
// domain: the EIP-712 domain to verify against (default: USDC on Base Sepolia).
export async function recoverSigner(p: PaymentPayload, domain: Domain = DEFAULT_DOMAIN): Promise<Address | null> {
  const a = p.payload.authorization;
  if (!canonicalSignature(p.payload.signature)) return null;
  try {
    return await recoverTypedDataAddress({
      domain,
      types: TRANSFER_TYPES,
      primaryType: "TransferWithAuthorization",
      message: {
        from: a.from,
        to: a.to,
        value: BigInt(a.value),
        validAfter: BigInt(a.validAfter),
        validBefore: BigInt(a.validBefore),
        nonce: a.nonce,
      },
      signature: p.payload.signature,
    });
  } catch {
    return null;
  }
}

export function usd(units: string | bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}
