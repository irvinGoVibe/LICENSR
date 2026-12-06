"use client";

import { BASE } from "@/lib/base";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { PROJECT, short } from "@/lib/model";


export function TopBar({ crumb }: { crumb?: React.ReactNode }) {
  const { state } = useStore();
  const approved = state.application.status === "approved";
  return (
    <header className="app-top">
      <Link href="/demo" aria-label="Licensr Studio, на главную"><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="Licensr" /></Link>
      <span className="crumb">{crumb ?? <>Методологии / <b>{PROJECT}</b></>}</span>
      <div className="right">
        {approved && <Link href="/demo" className="btn sm">В Студию</Link>}
        {state.wallet.address && <span className="net main">Base mainnet</span>}
        {state.wallet.address ? (
          <span className="addr">{short(state.wallet.address, 6, 4)}</span>
        ) : null}
      </div>
    </header>
  );
}

export function PageTitle({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="page-title">
      <h3>{title}<span className="dot">.</span></h3>
      {sub && <span className="sub">{sub}</span>}
      {children && <div className="acts">{children}</div>}
    </div>
  );
}

export function Copy({ text, label = "Копировать" }: { text: string; label?: string }) {
  return (
    <button
      type="button"
      className="copy"
      onClick={() => {
        try { void navigator.clipboard.writeText(text); } catch { /* clipboard blocked */ }
      }}
    >
      {label}
    </button>
  );
}
