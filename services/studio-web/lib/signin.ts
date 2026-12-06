// Wallet sign-in against the issuer workspace, the same exchange as its server page /login:
// POST /auth/nonce {address} -> personal_sign(hex(message)) -> POST /auth/verify {message, signature}; the server sets the cookie.

import { api, ApiError, type Session } from "./api";
import type { Eip1193, WalletKind } from "./wallet-bridge";

export const BASE_CHAIN = "0x2105";
export type Phase = "connect" | "chain" | "sign";

/** How long a phone over WalletConnect may stay silent before we ask to scan again. The nonce itself lives 5 minutes. */
const PHONE_TIMEOUT_MS = 180_000;

class SignInError extends Error {
  constructor(readonly code: string) { super(code); }
}

function hex(text: string) {
  return "0x" + Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, "0")).join("");
}

function withTimeout<T>(p: Promise<T>, ms: number, code: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new SignInError(code)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** Switch a plain EIP-1193 wallet to Base, adding the network when the wallet does not know it. No confirm(): the wallet asks itself. */
export async function ensureBase(eth: Eip1193) {
  const chain = String(await eth.request({ method: "eth_chainId" })).toLowerCase();
  if (chain === BASE_CHAIN) return;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: BASE_CHAIN }] });
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code !== 4902) throw e;
    await eth.request({ method: "wallet_addEthereumChain", params: [{
      chainId: BASE_CHAIN, chainName: "Base", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: ["https://mainnet.base.org"], blockExplorerUrls: ["https://basescan.org"],
    }] });
  }
  const now = String(await eth.request({ method: "eth_chainId" })).toLowerCase();
  if (now !== BASE_CHAIN) throw new SignInError("wrong_chain");
}

/** Sign the server message with this wallet and open the session. */
export async function exchange(eth: Eip1193, address: string, kind: WalletKind): Promise<Session> {
  const challenge = await api.authNonce(address);
  const ask = eth.request({ method: "personal_sign", params: [hex(challenge.message), address] }) as Promise<string>;
  const signature = await (kind === "phone" ? withTimeout(ask, PHONE_TIMEOUT_MS, "phone_timeout") : ask);
  if (typeof signature !== "string") throw new SignInError("bad_signature");
  return api.authVerify(challenge.message, signature);
}

function rejected(e: unknown) {
  const x = e as { code?: unknown; message?: unknown; cause?: { code?: unknown } } | null;
  const code = x?.code ?? x?.cause?.code;
  return code === 4001 || code === "ACTION_REJECTED" || /reject|denied|cancel/i.test(String(x?.message ?? ""));
}

/** Words for the person: what happened and what to do next. */
export function signInErrorText(e: unknown, phase: Phase, kind: WalletKind | null): string {
  if (e instanceof SignInError) {
    if (e.code === "phone_timeout") return "Your phone did not respond. Scan the QR code again.";
    if (e.code === "wrong_chain") return "Switch your wallet to Base and try again.";
    return "Your wallet did not return a signature. Try signing in again.";
  }
  if (e instanceof ApiError) {
    if (e.code === "login_nonce_expired" || e.code === "login_nonce_used" || e.code === "login_message_unknown") return "Your sign-in request expired. Try again.";
    if (e.code === "login_signature_invalid") return "The signature did not match your wallet. Use a standard Ethereum account to sign in.";
    if (e.code === "origin_mismatch") return "Open Studio from its official address and try again.";
    if (e.status === 429) return "Too many sign-in attempts. Wait a minute and try again.";
    return "Could not verify your sign-in. Try again.";
  }
  if (rejected(e)) {
    if (phase === "sign") return "Signature declined. You can try signing again.";
    if (phase === "chain") return "Switch to Base in your wallet to sign in.";
    return "Wallet connection declined.";
  }
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 4902) return "Add Base mainnet to your wallet and try again.";
  if (kind === "phone" && !(e instanceof TypeError)) return "Your phone did not respond. Scan the QR code again.";
  if (typeof code === "number") return "Your wallet returned an error. Try signing in again.";
  return "Could not reach Licensr. Try again in a moment.";
}
