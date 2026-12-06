// Session funding of the onchain scenario (DEC-0002 [agent-funded-account], owner's decision 05.12.2026): the
// Account's budget comes from the agent's own wallet, by its EIP-3009 signature, and Licensr pays only gas.
//
// Before the deadline the money goes through the Licensr key: the agent signs USDC transferWithAuthorization
// (from = agent, to = Licensr, value = the session budget), Licensr relays it, then the module's own approve +
// SpendGuard.fund move exactly the budget to the Account. The authorization nonce is the hash of the session's rules
// (fundingNonce), so the same signature is the agent's consent to this Account, this SpendGuard and these rules.
// The remainder is not refunded (SpendGuard v2 with refund comes after the deadline).
//
// Everything here is offline: the typed data, the nonce and the signature check. The chain reads (balance,
// authorizationState) and the relay live in the backends (spendBackend.ts).
import { encodeAbiParameters, getAddress, hashTypedData, isAddress, isAddressEqual, isHex, keccak256, recoverTypedDataAddress, type Address, type Hex } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { canonicalSignature, TRANSFER_TYPES } from "../x402";

/** EIP-712 domain of the token's EIP-3009 (USDC: name "USDC" on Base Sepolia, "USD Coin" on Base mainnet, version "2"). */
export type FundingDomain = { name: string; version: string; chainId: number; verifyingContract: Address };

/** What the funding authorization binds: the session's Account and every rule SpendGuard enforces for it. */
export type FundingRules = {
  account: Address;
  spendGuard: Address;
  chainId: number;
  payees: Address[];
  perPaymentLimit: bigint;
  budget: bigint;
  /** The sandbox session token (the Account's applicationId is `agent-check-<token>`). */
  token: string;
};

/** abi.encode order of the funding nonce preimage: keccak256(abi.encode(account, spendGuard, chainId, payees, perPaymentLimit, budget, token)). */
export const FUNDING_NONCE_PARAMS = [
  { name: "account", type: "address" },
  { name: "spendGuard", type: "address" },
  { name: "chainId", type: "uint256" },
  { name: "payees", type: "address[]" },
  { name: "perPaymentLimit", type: "uint256" },
  { name: "budget", type: "uint256" },
  { name: "sessionToken", type: "string" },
] as const;

export const FUNDING_NONCE_FORMULA =
  "keccak256(abi.encode(address account, address spendGuard, uint256 chainId, address[] payees, uint256 perPaymentLimit, uint256 budget, string sessionToken))";

export function fundingNonce(r: FundingRules): Hex {
  return keccak256(
    encodeAbiParameters(FUNDING_NONCE_PARAMS, [
      getAddress(r.account),
      getAddress(r.spendGuard),
      BigInt(r.chainId),
      r.payees.map((p) => getAddress(p)),
      r.perPaymentLimit,
      r.budget,
      r.token,
    ]),
  );
}

/** The preimage of the nonce as JSON (journal, funding request): anyone can recompute the hash from it. */
export const fundingPreimage = (r: FundingRules) => ({
  account: getAddress(r.account),
  spendGuard: getAddress(r.spendGuard),
  chainId: r.chainId,
  payees: r.payees.map((p) => getAddress(p)),
  perPaymentLimit: String(r.perPaymentLimit),
  budget: String(r.budget),
  sessionToken: r.token,
});

export type FundingAuthorization = { from: Address; to: Address; value: bigint; validAfter: bigint; validBefore: bigint; nonce: Hex };
/** The authorization as the agent sends it: numbers as decimal strings. */
export type WireFundingAuthorization = { from: string; to: string; value: string; validAfter: string; validBefore: string; nonce: string };
export type SignedFunding = { authorization: FundingAuthorization; signature: Hex };

export const toWireFunding = (a: FundingAuthorization): WireFundingAuthorization => ({
  from: a.from,
  to: a.to,
  value: String(a.value),
  validAfter: String(a.validAfter),
  validBefore: String(a.validBefore),
  nonce: a.nonce,
});

const UINT = /^(0|[1-9]\d{0,77})$/;
const MAX_UINT256 = (1n << 256n) - 1n;

/** Strict parse of what the agent sent; throws a readable reason. */
export function parseFunding(body: unknown): SignedFunding {
  const b = (body ?? {}) as { authorization?: Record<string, unknown>; signature?: unknown };
  const a = b.authorization;
  if (!a || typeof a !== "object") throw new Error("authorization is required");
  for (const k of ["from", "to"] as const) if (typeof a[k] !== "string" || !isAddress(a[k] as string, { strict: false })) throw new Error(`authorization.${k} must be a 0x address`);
  for (const k of ["value", "validAfter", "validBefore"] as const) {
    if (typeof a[k] !== "string" || !UINT.test(a[k] as string)) throw new Error(`authorization.${k} must be a decimal string`);
    if (BigInt(a[k] as string) > MAX_UINT256) throw new Error(`authorization.${k} is larger than uint256`);
  }
  if (typeof a.nonce !== "string" || !isHex(a.nonce) || a.nonce.length !== 66) throw new Error("authorization.nonce must be 32 bytes of hex");
  if (typeof b.signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(b.signature)) throw new Error("signature must be 65 bytes of hex");
  return {
    authorization: {
      from: getAddress(a.from as string),
      to: getAddress(a.to as string),
      value: BigInt(a.value as string),
      validAfter: BigInt(a.validAfter as string),
      validBefore: BigInt(a.validBefore as string),
      nonce: (a.nonce as string).toLowerCase() as Hex,
    },
    signature: b.signature as Hex,
  };
}

export const fundingTypedData = (domain: FundingDomain, message: FundingAuthorization) => ({
  domain,
  types: TRANSFER_TYPES,
  primaryType: "TransferWithAuthorization" as const,
  message,
});

/** Agent side, offline: the EIP-3009 signature of the funding authorization (control buyer, tests). */
export function signFunding(agent: PrivateKeyAccount, domain: FundingDomain, message: FundingAuthorization): Promise<Hex> {
  return agent.signTypedData(fundingTypedData(domain, message));
}

/** Window of the authorization: the sandbox offers chainTime + FUNDING_TTL_SEC. */
export const FUNDING_TTL_SEC = 3_600n;
/** At arrival the window must stay open at least this long: setup (mint, configuration) comes before the relay. */
export const FUNDING_MIN_LEFT_SEC = 600n;
/** The longest window accepted: an authorization valid for days is a standing consent, not a session's. */
export const FUNDING_MAX_TTL_SEC = 86_400n;

/** Offline checks, in this order; the first failed one is the refusal. Every code is the agent's: it signed so. */
export type FundingChecks = { signature: boolean; signer: boolean; recipient: boolean; amount: boolean; nonce: boolean; window: boolean };
export const FUNDING_REFUSALS: Record<keyof FundingChecks, string> = {
  signature: "invalid_signature",
  signer: "wrong_signer",
  recipient: "wrong_recipient",
  amount: "wrong_amount",
  nonce: "wrong_nonce",
  window: "bad_window",
};

export type FundingCheck = { digest: Hex; signer: Address | null; checks: FundingChecks; refusal: string | null };

/**
 * The signature against what the session expects: an ECDSA signature of the enrolled wallet (canonical, as USDC
 * requires) over this domain, to Licensr, for exactly the budget, with the rules hash as nonce and a window open now
 * that leaves time for setup.
 */
export async function checkFunding(
  f: SignedFunding,
  want: { domain: FundingDomain; wallet: Address; licensr: Address; budget: bigint; nonce: Hex; chainTime: bigint },
): Promise<FundingCheck> {
  const a = f.authorization;
  const typed = fundingTypedData(want.domain, a);
  const digest = hashTypedData(typed);
  let signer: Address | null = null;
  if (canonicalSignature(f.signature)) {
    try {
      signer = await recoverTypedDataAddress({ ...typed, signature: f.signature });
    } catch {
      signer = null;
    }
  }
  const checks: FundingChecks = {
    signature: !!signer && isAddressEqual(signer, a.from),
    signer: isAddressEqual(a.from, want.wallet),
    recipient: isAddressEqual(a.to, want.licensr),
    amount: a.value === want.budget,
    nonce: a.nonce.toLowerCase() === want.nonce.toLowerCase(),
    window:
      a.validAfter <= want.chainTime &&
      a.validBefore >= want.chainTime + FUNDING_MIN_LEFT_SEC &&
      a.validBefore <= want.chainTime + FUNDING_MAX_TTL_SEC,
  };
  const failed = (Object.keys(checks) as (keyof FundingChecks)[]).find((k) => !checks[k]);
  return { digest, signer, checks, refusal: failed ? FUNDING_REFUSALS[failed] : null };
}
