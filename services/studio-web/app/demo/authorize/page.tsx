"use client";

import { BASE } from "@/lib/base";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { PROJECT, short } from "@/lib/model";

const CALLBACK: Record<string, string> = {
  Claude: "claude.ai/api/mcp/auth_callback",
  ChatGPT: "chatgpt.com/connector_platform_oauth_redirect",
  Codex: "localhost:1455/callback",
};

function Consent() {
  const { state, act, ready } = useStore();
  const router = useRouter();
  const q = useSearchParams();
  const client = (q.get("client") as "Claude" | "Codex" | "ChatGPT") || "Claude";
  const [perm, setPerm] = useState({ read: true, propose: true, check: true });
  const [done, setDone] = useState(false);

  if (!ready) return null;
  if (!state.wallet.signedIn) {
    return <div className="consent"><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="" /><h3 style={{ margin: "18px 0 8px" }}>Sign-in required</h3><p className="small muted">{client} is requesting access to Studio. Sign in with your wallet to continue.</p><Link className="btn primary" href="/demo/login">Sign in</Link></div>;
  }
  if (state.application.status !== "approved") {
    return <div className="consent"><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="" /><h3 style={{ margin: "18px 0 8px" }}>MCP access unavailable</h3><p className="small muted">MCP access opens once Licensr approves your issuer application.</p><Link className="btn" href="/demo/application">View application</Link></div>;
  }
  if (done) {
    return <div className="consent"><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="" /><h3 style={{ margin: "18px 0 8px" }}>Access granted</h3><p className="small muted">Return to {client} and ask it to show the current methodology step.</p><Link className="btn" href="/demo">Back to Studio</Link></div>;
  }

  const scopes = [perm.read && "project:read", perm.propose && "project:propose", perm.check && "project:check"].filter(Boolean) as string[];
  const rows = [
    { k: "read" as const, t: "Read the draft", d: "Steps, rules, scenarios, and documents", s: "project:read" },
    { k: "propose" as const, t: "Propose changes", d: "You review each proposal before it applies", s: "project:propose" },
    { k: "check" as const, t: "Run draft checks", d: "Lint and validate the current step", s: "project:check" },
  ];
  return (
    <div className="consent">
      <img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="" />
      <p className="small muted" style={{ margin: "18px 0 4px" }}>Signed in as <span className="mono">{short(state.wallet.address ?? "", 6, 4)}</span></p>
      <h3 style={{ fontSize: 20, margin: "0 0 6px", letterSpacing: "-.01em" }}>{client} requests access to Licensr Studio</h3>
      <p className="small muted" style={{ margin: "0 0 16px" }}>Client registered automatically (DCR). Callback: <span className="mono">{CALLBACK[client]}</span></p>
      <div className="field" style={{ marginBottom: 12 }}><label htmlFor="proj">Project</label><select id="proj" className="ctl"><option>{PROJECT}</option></select></div>
      {rows.map((r) => (
        <label key={r.k} className="perm" style={{ cursor: r.k === "read" ? "default" : "pointer" }}>
          <input type="checkbox" checked={perm[r.k]} disabled={r.k === "read"} onChange={(e) => setPerm({ ...perm, [r.k]: e.target.checked })} style={{ accentColor: "var(--ink)", marginTop: 3 }} />
          <div><b>{r.t}</b><br /><span className="muted">{r.d}</span> · <span className="mono">{r.s}</span></div>
        </label>
      ))}
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn primary" style={{ flex: 1, justifyContent: "center" }} onClick={() => { act.mcpConnect(client, scopes); setDone(true); }}>Allow</button>
        <button className="btn" onClick={() => router.push("/demo")}>Cancel</button>
      </div>
      <p className="small muted" style={{ margin: "14px 0 0" }}>These permissions allow reading, proposing changes, and checking steps. Runs, submissions, and signatures require your action in Studio.</p>
    </div>
  );
}

export default function Authorize() {
  return (
    <div style={{ minHeight: "100vh", padding: "24px 16px" }}>
      <Suspense fallback={null}><Consent /></Suspense>
    </div>
  );
}
