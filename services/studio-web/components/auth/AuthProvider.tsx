"use client";

// Wallet layer of the Studio. With NEXT_PUBLIC_PRIVY_APP_ID: Privy (browser wallets, MetaMask on a phone over
// WalletConnect QR, email or Google with an embedded wallet). Without it: browser wallets over EIP-6963.
// Privy lives only in client components, so STATIC_EXPORT=1 still builds.

import { useEffect, useSyncExternalStore } from "react";
import { PrivyProvider, usePrivy, useWallets, type ConnectedWallet } from "@privy-io/react-auth";
import { base } from "viem/chains";
import { BASE } from "@/lib/base";
import { setSignOut, setWallets, type Eip1193, type WalletKind } from "@/lib/wallet-bridge";

/** Public Privy app ID (no secret). Set NEXT_PUBLIC_PRIVY_APP_ID= (empty) at build time to sign in with browser wallets only. */
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "cmxawy7n600y40hjs3wephtm4";
const WALLETCONNECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || undefined;
/** rdns of the EIP-6963 wallet used for the last sign-in without Privy, to find it again after a reload. */
export const RDNS_KEY = "licensr-wallet-rdns";

export function kindOf(w: Pick<ConnectedWallet, "connectorType" | "walletClientType">): WalletKind {
  if (w.connectorType === "wallet_connect" || w.connectorType === "wallet_connect_v2") return "phone";
  if (w.connectorType === "embedded" || w.walletClientType === "privy") return "embedded";
  return "injected";
}

export function labelOf(w: Pick<ConnectedWallet, "connectorType" | "walletClientType" | "meta">): string {
  const k = kindOf(w);
  if (k === "embedded") return "кошелёк Privy";
  if (k === "phone") return `${w.meta?.name || "MetaMask"} на телефоне`;
  return w.meta?.name || "кошелёк браузера";
}

/** Theme of the Studio (saved choice or system), so the Privy window matches it. */
function useDark() {
  return useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      mq.addEventListener("change", cb);
      return () => { mo.disconnect(); mq.removeEventListener("change", cb); };
    },
    () => {
      const t = document.documentElement.dataset.theme;
      return t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    },
    () => false,
  );
}

/**
 * Disconnect every wallet (ends WalletConnect sessions, so the next sign-in shows a fresh QR; MetaMask ignores it)
 * and end the Privy session. Waits for both; a failure is logged and rethrown after the rest has run.
 */
export async function privySignOut(wallets: ConnectedWallet[], authenticated: boolean, logout: () => Promise<void>) {
  const failures: unknown[] = [];
  for (const w of wallets) {
    try { await Promise.resolve(w.disconnect() as unknown); } catch (e) { failures.push(e); console.error(`Licensr: disconnect of ${w.address} failed`, e); }
  }
  if (authenticated) {
    try { await logout(); } catch (e) { failures.push(e); console.error("Licensr: Privy logout failed", e); }
  }
  if (failures.length) throw failures[0];
}

/** Keeps lib/wallet-bridge in step with the Privy wallets and teaches it to sign out. */
function PrivyBridge() {
  const { wallets } = useWallets();
  const { logout, authenticated } = usePrivy();
  useEffect(() => {
    let live = true;
    void Promise.all(wallets.filter((w) => w.type === "ethereum").map(async (w) => {
      try { return { address: w.address, provider: (await w.getEthereumProvider()) as Eip1193, kind: kindOf(w), label: labelOf(w) }; } catch { return null; }
    })).then((list) => { if (live) setWallets(list.filter((x): x is NonNullable<typeof x> => !!x)); });
    return () => { live = false; };
  }, [wallets]);
  useEffect(() => {
    setSignOut(() => privySignOut(wallets, authenticated, logout));
  }, [wallets, authenticated, logout]);
  return null;
}

/** Without Privy: find the wallet of the last sign-in again (EIP-6963) so the Master signature uses the same wallet. */
function Eip6963Bridge() {
  useEffect(() => {
    let rdns: string | null = null;
    try { rdns = window.localStorage.getItem(RDNS_KEY); } catch { /* storage blocked */ }
    if (!rdns) return;
    const onAnnounce = (ev: Event) => {
      const d = (ev as CustomEvent<{ info?: { rdns?: string; name?: string }; provider?: Eip1193 }>).detail;
      if (!d?.provider || d.info?.rdns !== rdns) return;
      const provider = d.provider;
      void (provider.request({ method: "eth_accounts" }) as Promise<string[]>).then((acc) => {
        if (acc?.[0]) setWallets([{ address: acc[0], provider, kind: "injected", label: d.info?.name ?? "кошелёк браузера" }]);
      }).catch(() => undefined);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const dark = useDark();
  if (!PRIVY_APP_ID) return <>{children}<Eip6963Bridge /></>;
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["wallet", "email", "google"],
        appearance: {
          theme: dark ? "dark" : "light",
          accentColor: dark ? "#FF650F" : "#D83E00",
          logo: `${BASE}/brand/${dark ? "logo-dark" : "logo"}.svg`,
          landingHeader: "Вход в Licensr Studio",
          loginMessage: "Кошелёк эмитента, почта или Google",
          showWalletLoginFirst: true,
          // Brief order. Rabby shows when installed, otherwise Privy fills the slot from its WalletConnect list (e.g. 1inch);
          // wallet_connect gives the phone QR; other installed extensions follow through detection
          walletList: ["metamask", "rabby_wallet", "coinbase_wallet", "wallet_connect", "detected_ethereum_wallets"],
          walletChainType: "ethereum-only",
        },
        // The server verifies sign-in with viem verifyMessage, EOA only: no smart wallets anywhere
        externalWallets: { coinbaseWallet: { config: { preference: { options: "eoaOnly" } } } },
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
        defaultChain: base,
        supportedChains: [base],
        ...(WALLETCONNECT_ID ? { walletConnectCloudProjectId: WALLETCONNECT_ID } : {}),
      }}
    >
      {children}
      <PrivyBridge />
    </PrivyProvider>
  );
}
