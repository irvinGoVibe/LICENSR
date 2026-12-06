"use client";

// Studio sign-in screen: connect a wallet -> switch it to Base -> sign the server message.
// With Privy the wallet comes from its window (extension, MetaMask on a phone over QR, email or Google);
// without Privy from the browser wallets announced over EIP-6963.

import { useEffect, useRef, useState } from "react";
import { useConnectOrCreateWallet, useConnectWallet, useModalStatus, usePrivy, useWallets, type BaseConnectedEthereumWallet } from "@privy-io/react-auth";
import { shortHex } from "@/lib/api";
import { BASE_CHAIN, ensureBase, exchange, signInErrorText, type Phase } from "@/lib/signin";
import { rememberSignIn, setWallets, type Eip1193, type WalletKind } from "@/lib/wallet-bridge";
import { kindOf, labelOf, privySignOut, PRIVY_APP_ID, RDNS_KEY } from "./AuthProvider";
import "./signin.css";

type Status = { phase: Phase | "done"; working: boolean; kind: WalletKind | null; note: string; error: string };
const IDLE: Status = { phase: "connect", working: false, kind: null, note: "", error: "" };
const NOT_MONEY = "Это подпись для входа. Она не отправляет транзакцию и не тратит деньги.";

function hint(s: Status): string {
  const phone = s.kind === "phone";
  if (s.phase === "connect") return s.working ? "Выберите кошелёк в окне. MetaMask на телефоне: выберите MetaMask и отсканируйте QR-код приложением MetaMask." : "";
  if (s.phase === "chain") return s.note || (phone ? "Подтвердите переключение на Base в MetaMask на телефоне." : "Подтвердите переключение на Base в кошельке.");
  if (s.phase === "sign") return phone ? "Подтвердите подпись в MetaMask на телефоне." : s.kind === "embedded" ? "Подтвердите подпись в окне Privy." : "Подпишите сообщение в кошельке.";
  return "Вход выполнен, открываю Студию…";
}

function Steps({ s }: { s: Status }) {
  const order: Phase[] = ["connect", "chain", "sign"];
  const at = s.phase === "done" ? 3 : order.indexOf(s.phase);
  const label: Record<Phase, string> = { connect: "Подключить кошелёк", chain: "Переключить на Base", sign: "Подписать вход" };
  return (
    <ol className="lsteps" aria-label="Шаги входа">
      {order.map((p, i) => {
        const state = i < at ? "done" : i === at ? (s.error ? "err" : s.working ? "now" : "next") : "todo";
        return (
          <li key={p} className={`lstep is-${state}`} aria-current={i === at ? "step" : undefined}>
            <span className="lstep-mk" aria-hidden="true">{state === "done" ? "✓" : state === "now" ? <span className="spin" /> : i + 1}</span>
            <span>{label[p]}</span>
            {state === "done" && <span className="sr-only"> (готово)</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Panel({ s, children }: { s: Status; children: React.ReactNode }) {
  const h = s.error ? "" : hint(s);
  return (
    <>
      <h3>Войдите кошельком эмитента<span className="dot">.</span></h3>
      <p className="muted">Студия работает в сети Base. Кошелёк подтверждает, что вы владелец адреса эмитента.</p>
      <Steps s={s} />
      {h && <p className="lhint" role="status">{h}</p>}
      {s.error && <p className="s-warn" role="alert">{s.error}</p>}
      <p className="cnote">{NOT_MONEY}</p>
      <div className="lactions">{children}</div>
    </>
  );
}

/** Shared runner: the three steps for an address and a way to reach its wallet. */
function useRunner(onDone: () => void) {
  const [s, setS] = useState<Status>(IDLE);
  const running = useRef(false);
  const run = async (kind: WalletKind, connect: () => Promise<string>, toBase: () => Promise<Eip1193>, remember: (address: string, eth: Eip1193) => void) => {
    if (running.current) return;
    running.current = true;
    let phase: Phase = "connect";
    const step = (p: Phase, note = "") => { phase = p; setS({ phase: p, working: true, kind, note, error: "" }); };
    try {
      step("connect");
      const address = await connect();
      step("chain");
      const eth = await toBase();
      step("sign");
      await exchange(eth, address, kind);
      remember(address, eth);
      setS({ phase: "done", working: true, kind, note: "", error: "" });
      onDone();
    } catch (e) {
      setS({ phase, working: false, kind, note: "", error: signInErrorText(e, phase, kind) });
    } finally { running.current = false; }
  };
  return { s, setS, run, running };
}

// ---------- With Privy ----------

/** One connection of one wallet: the same address can be connected as an extension and over WalletConnect. */
const keyOf = (w: Pick<BaseConnectedEthereumWallet, "address" | "connectorType">) => `${w.address.toLowerCase()}|${w.connectorType}`;

function PrivySignIn({ onDone }: { onDone: () => void }) {
  const { ready, authenticated, logout } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { s, setS, run, running } = useRunner(onDone);
  const { isOpen } = useModalStatus();
  const latest = useRef(wallets);
  latest.current = wallets;
  /** Connections present before the window opened; null when no window of ours is pending. */
  const before = useRef<Set<string> | null>(null);
  /** Set when the window closed: from then on only a connection that is new since opening may start the sign-in. */
  const closedAt = useRef<number | null>(null);
  const lastKey = useRef<string | null>(null);
  /** The wallet the person picked in this window, reported by Privy at the moment of connecting. */
  const picked = useRef<BaseConnectedEthereumWallet | null>(null);

  const start = (w: BaseConnectedEthereumWallet) => {
    before.current = null; closedAt.current = null; picked.current = null;
    lastKey.current = keyOf(w);
    const kind = kindOf(w);
    return run(kind,
      async () => w.address,
      async () => {
        if (w.chainId !== `eip155:${parseInt(BASE_CHAIN, 16)}`) {
          setS({ phase: "chain", working: true, kind, note: kind === "phone" ? "Кошелёк в другой сети, переключаем на Base. Подтвердите на телефоне." : "Кошелёк в другой сети, переключаем на Base.", error: "" });
          await w.switchChain(8453);
        }
        // switchChain does not update earlier providers: take a fresh one
        const eth = (await w.getEthereumProvider()) as Eip1193;
        if (kind !== "embedded") await ensureBase(eth);
        return eth;
      },
      (address) => rememberSignIn({ address, kind, label: labelOf(w) })); // PrivyBridge mirrors the providers
  };

  /**
   * The wallet chosen in this window: the one Privy reported as connected while it was open (also when it was
   * connected before), or, after email or Google, the embedded wallet created by this login. Never another wallet.
   */
  const chosen = (): BaseConnectedEthereumWallet | undefined => {
    const was = before.current;
    if (!was) return undefined;
    const p = picked.current;
    if (p) return latest.current.find((w) => keyOf(w) === keyOf(p)) ?? p;
    return latest.current.find((w) => w.type === "ethereum" && kindOf(w) === "embedded" && !was.has(keyOf(w)));
  };
  const cancelled = (text = "Окно закрыто, вход отменён. Нажмите «Подключить кошелёк», чтобы попробовать снова.") => {
    before.current = null; closedAt.current = null; picked.current = null;
    setS({ ...IDLE, error: text });
  };

  // Privy reports a closed window as success whenever any wallet is connected, and passes the first one: ignore that
  // wallet and decide by what was picked in the window.
  useConnectWallet({
    onSuccess: ({ wallet }) => { if (before.current && wallet.type === "ethereum") picked.current = wallet as BaseConnectedEthereumWallet; },
  });
  const { connectOrCreateWallet } = useConnectOrCreateWallet({
    onSuccess: () => { if (before.current) closedAt.current = Date.now(); },
    onError: (code) => {
      if (running.current) return;
      cancelled(/wallet_connect|timeout/i.test(String(code)) ? "Телефон не ответил, отсканируйте QR снова." : undefined);
    },
  });

  // After the window: start the new connection, or call it a cancel. Email and Google create the embedded
  // wallet a moment after the window closes, so a new connection gets a few seconds to appear.
  useEffect(() => {
    if (running.current || !before.current || closedAt.current === null) return;
    const w = chosen();
    if (w) { void start(w); return; }
    const t = window.setTimeout(() => { if (!running.current && before.current && !chosen()) cancelled(); }, Math.max(0, closedAt.current + 6000 - Date.now()));
    return () => window.clearTimeout(t);
  });
  // A window closed without either callback (should not happen): treat it like onSuccess
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen) { wasOpen.current = true; return; }
    if (wasOpen.current && before.current && closedAt.current === null) closedAt.current = Date.now();
    wasOpen.current = false;
  }, [isOpen]);

  const open = () => {
    before.current = new Set(latest.current.map(keyOf));
    closedAt.current = null; picked.current = null;
    setS({ ...IDLE, working: true });
    connectOrCreateWallet();
  };
  const leavePrivy = async () => {
    setS({ ...IDLE, working: true });
    try { await privySignOut(latest.current, authenticated, logout); setS(IDLE); }
    catch { setS({ ...IDLE, error: "Не удалось выйти из Privy. Обновите страницу и повторите." }); }
  };

  const known = wallets.filter((w) => w.type === "ethereum");
  const last = known.find((w) => keyOf(w) === lastKey.current);
  const retry = s.error && s.phase !== "connect" && !!lastKey.current;
  const list = !s.working && known.length > 0 && (
    <div className="lknown">
      <span className="small muted">{authenticated ? "Кошельки этой сессии Privy:" : "Уже подключены:"}</span>
      {known.map((w) => <button key={keyOf(w)} className="btn sm" onClick={() => void start(w)}>Подписать: {shortHex(w.address)} · {labelOf(w)}</button>)}
    </div>
  );
  if (!ready || !walletsReady) return <Panel s={s}><button className="btn primary" disabled><span className="spin" aria-hidden="true" /> Загружаю окно входа…</button></Panel>;
  // Privy session still live while the server session is gone: the SDK will not open its window, so offer the
  // wallets of that session or a way out of it.
  if (authenticated && !s.working && s.phase === "connect") {
    return (
      <Panel s={s}>
        <p className="lhint" style={{ flexBasis: "100%", margin: 0 }}>Вы ещё в сессии Privy. Подпишите вход одним из её кошельков или выйдите из Privy и войдите заново.</p>
        {list}
        <button className="btn" onClick={() => void leavePrivy()}>Выйти из Privy</button>
      </Panel>
    );
  }
  return (
    <Panel s={s}>
      {retry && (last
        ? <button className="btn primary" onClick={() => void start(last)}>{s.phase === "sign" ? "Подписать снова" : "Повторить"}</button>
        : <p className="small muted" style={{ flexBasis: "100%", margin: 0 }}>Кошелёк, которым вы входили, отключился. Подключите его снова.</p>)}
      <button className={`btn ${retry && last ? "" : "primary"}`} disabled={s.working} onClick={authenticated ? () => void leavePrivy() : open}>{authenticated ? "Выйти из Privy" : "Подключить кошелёк"}</button>
      {list}
    </Panel>
  );
}

// ---------- Without Privy: EIP-6963 browser wallets ----------

interface Found { id: string; name: string; icon?: string; rdns?: string; provider: Eip1193 }

function useBrowserWallets() {
  const [found, setFound] = useState<Found[]>([]);
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    const onAnnounce = (ev: Event) => {
      const d = (ev as CustomEvent<{ info?: { uuid?: string; name?: string; icon?: string; rdns?: string }; provider?: Eip1193 }>).detail;
      if (!d?.provider || !d.info?.uuid) return;
      const f: Found = { id: d.info.uuid, name: d.info.name || "Кошелёк", icon: d.info.icon, rdns: d.info.rdns, provider: d.provider };
      setFound((xs) => (xs.some((x) => x.id === f.id) ? xs : [...xs, f].sort((a, b) => Number(b.rdns === "io.metamask") - Number(a.rdns === "io.metamask"))));
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    // Older wallets only inject window.ethereum
    const t = window.setTimeout(() => {
      setFound((xs) => {
        const legacy = (window as unknown as { ethereum?: Eip1193 }).ethereum;
        return xs.length || !legacy ? xs : [{ id: "legacy", name: "Кошелёк браузера", provider: legacy }];
      });
      setLooked(true);
    }, 400);
    return () => { window.removeEventListener("eip6963:announceProvider", onAnnounce); window.clearTimeout(t); };
  }, []);
  return { found, looked };
}

function BrowserSignIn({ onDone }: { onDone: () => void }) {
  const { found, looked } = useBrowserWallets();
  const { s, run } = useRunner(onDone);
  const [last, setLast] = useState<Found | null>(null);
  const start = (f: Found) => {
    setLast(f);
    return run("injected",
      async () => {
        const acc = (await f.provider.request({ method: "eth_requestAccounts" })) as string[];
        if (!acc?.[0]) throw new Error("no account");
        return acc[0];
      },
      async () => { await ensureBase(f.provider); return f.provider; },
      (address) => {
        setWallets([{ address, provider: f.provider, kind: "injected", label: f.name }]);
        rememberSignIn({ address, kind: "injected", label: f.name });
        try { if (f.rdns) window.localStorage.setItem(RDNS_KEY, f.rdns); else window.localStorage.removeItem(RDNS_KEY); } catch { /* storage blocked */ }
      });
  };
  const mobile = typeof navigator !== "undefined" && /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  const deep = typeof window !== "undefined" ? `https://metamask.app.link/dapp/${window.location.host}${window.location.pathname}` : "";
  return (
    <Panel s={s}>
      {!looked && !found.length ? <button className="btn primary" disabled><span className="spin" aria-hidden="true" /> Ищу кошельки в браузере…</button>
        : found.length ? (
          <div className="lwallets" role="group" aria-label="Кошельки в браузере">
            {s.error && last && s.phase !== "connect" && <button className="btn primary" onClick={() => void start(last)}>{s.phase === "sign" ? "Подписать снова" : "Повторить"}</button>}
            {found.map((f) => (
              <button key={f.id} className="btn lwallet" disabled={s.working} onClick={() => void start(f)}>
                {f.icon ? <img src={f.icon} alt="" width={20} height={20} /> : <span className="lwallet-ph" aria-hidden="true" />}
                <span>{f.name}</span>
              </button>
            ))}
          </div>
        ) : (
          <div>
            <p className="s-warn">Кошелёк в браузере не найден. Установите MetaMask или откройте Студию в приложении MetaMask.</p>
            <div className="row" style={{ marginTop: 10 }}>
              {mobile ? <a className="btn primary" href={deep}>Открыть в MetaMask</a> : <a className="btn primary" href="https://metamask.io/download/" target="_blank" rel="noreferrer noopener">Установить MetaMask</a>}
            </div>
          </div>
        )}
    </Panel>
  );
}

/** The sign-in card body; calls onDone once the server session cookie is set. */
export function WalletSignIn({ onDone }: { onDone: () => void }) {
  return PRIVY_APP_ID ? <PrivySignIn onDone={onDone} /> : <BrowserSignIn onDone={onDone} />;
}
