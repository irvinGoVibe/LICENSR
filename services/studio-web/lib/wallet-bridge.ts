// The wallet the issuer signed in with, shared outside React: lib/live.tsx signs the Master Certificate with it.
// Filled by the Privy bridge (extension, phone over WalletConnect QR, embedded wallet) or by the EIP-6963 fallback.

export type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
/** injected: browser extension; phone: WalletConnect session (QR or deep link); embedded: Privy wallet behind email or Google. */
export type WalletKind = "injected" | "phone" | "embedded";
export interface WalletEntry { address: string; provider: Eip1193; kind: WalletKind; label: string }
/** Which wallet opened the server session: kept across reloads so the Master signature goes to the same wallet. */
export interface SignInRecord { address: string; kind: WalletKind; label: string }

const RECORD_KEY = "licensr-signin-wallet";
let entries: WalletEntry[] = [];
let signOut: () => Promise<void> = async () => undefined;

export function setWallets(next: WalletEntry[]) { entries = next; }
export function setSignOut(fn: () => Promise<void>) { signOut = fn; }

export function rememberSignIn(r: SignInRecord) {
  try { window.localStorage.setItem(RECORD_KEY, JSON.stringify(r)); } catch { /* storage blocked: address match still applies */ }
}
function signInRecord(): SignInRecord | null {
  try { const v = JSON.parse(window.localStorage.getItem(RECORD_KEY) ?? "null"); return v && typeof v.address === "string" ? v : null; } catch { return null; }
}

/**
 * Provider of the wallet that signed in with this address: same address and, when known, the same kind
 * (extension, phone, embedded). A connected wallet with another address is never used. With no connected
 * wallets at all (session from the server page /login) the legacy window.ethereum is returned; the caller
 * still compares its account with the session before signing.
 */
export function pickWallet(address: string | undefined, legacy: Eip1193 | null): Eip1193 | null {
  if (!entries.length) return legacy;
  const lc = address?.toLowerCase();
  if (!lc) return null;
  const same = entries.filter((e) => e.address.toLowerCase() === lc);
  const rec = signInRecord();
  const kind = rec && rec.address.toLowerCase() === lc ? rec.kind : null;
  return (kind ? same.find((e) => e.kind === kind) : undefined)?.provider ?? same[0]?.provider ?? null;
}

/** True when wallets are connected but none has the session address. */
export function wrongWallet(address: string | undefined): boolean {
  return entries.length > 0 && !entries.some((e) => e.address.toLowerCase() === address?.toLowerCase());
}

/** True when signing with this provider goes to the phone over WalletConnect. */
export function onPhone(provider: Eip1193 | null): boolean {
  return !!provider && entries.some((e) => e.provider === provider && e.kind === "phone");
}

/** Ends the Privy session and drops WalletConnect sessions; a no-op without Privy. Failures go to the console. */
export async function signOutWallets() {
  try { await signOut(); } catch (e) { console.error("Licensr: wallet sign-out failed; the server session is already closed", e); }
  try { window.localStorage.removeItem(RECORD_KEY); } catch { /* storage blocked */ }
}
