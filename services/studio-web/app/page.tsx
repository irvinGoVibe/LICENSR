"use client";

import { useEffect, useState } from "react";
import { BASE } from "@/lib/base";
import { LiveProvider, useLive } from "@/lib/live";
import { shortHex, type Profile } from "@/lib/api";
import { Modal } from "@/components/Modal";
import { StudioPassword } from "@/components/auth/StudioPassword";
import { WalletSignIn } from "@/components/auth/SignIn";
import { WorkflowCabinet } from "@/components/live/WorkflowCabinet";

function Logo() {
  return <><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="Licensr" /></>;
}

// ---------- Sign-in and access ----------

function Center({ children }: { children: React.ReactNode }) {
  return <div className="lgate live-gate"><div className="lgate-in"><div className="s-brand" style={{ border: 0, padding: 0, height: "auto", marginBottom: 20 }}><Logo /><span>Studio</span></div>{children}</div></div>;
}

function SignIn({ onPreview }: { onPreview: () => void }) {
  const { act } = useLive();
  const [password, setPassword] = useState(false);
  return (
    <div className="signin-page" lang="en">
      <header className="signin-brand"><Logo /><span>Studio</span></header>
      <main className="signin-layout" aria-labelledby="signin-title">
        <div className="signin-art" aria-hidden="true">
          <img src={`${BASE}/brand/studio-workflow.webp`} alt="" width={1374} height={1145} fetchPriority="high" />
        </div>
        <section className="signin-content">
          <div className="signin-copy">
            <h1 id="signin-title">AI agent <span className="signin-title-line">certification<span className="dot">.</span></span></h1>
            <p className="signin-lead">Build and test assessment methodologies.</p>
            <WalletSignIn onDone={() => void act.boot()} />
            <div style={{ margin: "16px 0" }}><button className="btn" onClick={() => setPassword(true)}>Sign in with password</button></div>
            {password && <StudioPassword onClose={() => setPassword(false)} onSignIn={act.boot} />}
            <button type="button" className="linkish" onClick={onPreview}>Explore workflows</button>
          </div>
        </section>
      </main>
    </div>
  );
}

/** Sign out; if the server did not confirm it, say so and stay: the session cookie may still be live. */
function LogoutButton({ style }: { style?: React.CSSProperties }) {
  const { act } = useLive();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const out = async () => { setState("busy"); if (!(await act.logout())) setState("failed"); };
  return (
    <>
      <button type="button" className="linkish small" onClick={out} disabled={state === "busy"} style={style}>{state === "busy" ? "Signing out…" : "Sign out"}</button>
      {state === "failed" && <span className="s-warn small" role="alert" style={{ flexBasis: "100%" }}>The exit isn't complete: the server hasn't confirmed it, the session is still active. Check the link and press "Exit" again.</span>}
    </>
  );
}

/** Licensr admin pages, as on the server sign-in page. */
function AdminLinks() {
  const { session } = useLive();
  if (!session?.admin) return null;
  return <span className="small"><a className="linkish" href="/admin">Issuer applications</a> · <a className="linkish" href="/admin/accreditation">Package accreditation</a></span>;
}

const STATUS_LABEL: Record<string, string> = { draft: "draft", submitted: "under review by Licensr", needs_info: "Needs clarification", approved: "approved", rejected: "rejected" };

function Application({ onClose }: { onClose: () => void }) {
  const { issuer, act, busy, session, lastError } = useLive();
  const [f, setF] = useState<Profile>(issuer?.profile ?? { name: "", contact: "", expertise: "", experience: "", links: [] });
  const [links, setLinks] = useState((issuer?.profile.links ?? []).join("\n"));
  const [saved, setSaved] = useState(false);
  if (!issuer) return null;
  const st = issuer.status;
  const canEdit = st === "draft" || st === "needs_info" || st === "rejected";
  const profile = (): Profile => ({ ...f, links: links.split(/\s+/).map((x) => x.trim()).filter(Boolean) });
  const save = async () => { setSaved(await act.saveProfile(profile())); };
  const submit = async () => { if (await act.saveProfile(profile())) await act.submitApplication(); };
  const ready = f.name.trim() && f.contact.trim() && f.expertise.trim() && f.experience.trim();
  const app = issuer.application;
  const field = (k: keyof Omit<Profile, "links">, label: string, area = false) => (
    <label className="lfield"><span>{label}</span>{area
      ? <textarea className="ctl" rows={3} value={f[k]} disabled={!canEdit} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setSaved(false); }} />
      : <input className="ctl" value={f[k]} disabled={!canEdit} data-autofocus={k === "name" && canEdit ? "" : undefined} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setSaved(false); }} />}</label>
  );
  return (
    <Modal label="Test stand and MCP access" className="modal issuer-access" onClose={onClose}>
      <h3>Test stand and MCP access</h3>
      <p className="muted small">Wallet <span className="mono">{shortHex(session?.address)}</span> · Status: <b>{STATUS_LABEL[st]}</b></p>
      {st === "draft" && <p className="muted small">Apply to run assessments and connect MCP assistants.</p>}
      {app?.adminComment && <p className="cnote">Licensr feedback: {app.adminComment}</p>}
      {st === "submitted" && <p className="cnote">Licensr is reviewing the application. This page updates when a decision is available.</p>}
      {lastError && <p className="s-warn" role="alert" style={{ marginTop: 12 }}>{lastError}</p>}
      <div className="lform">
        {field("name", "Name or organization")}
        {field("contact", "Contact")}
        {field("expertise", "Expertise: Which agents and risks do you assess?", true)}
        {field("experience", "Experience", true)}
        <label className="lfield"><span>HTTPS links, one per line</span><textarea className="ctl" rows={2} value={links} disabled={!canEdit} onChange={(e) => { setLinks(e.target.value); setSaved(false); }} /></label>
      </div>
      {canEdit && (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={!ready || !!busy} onClick={submit}>{st === "needs_info" ? "Submit clarification" : "Submit application"}</button>
          <button className="btn" disabled={!!busy} onClick={save}>{saved ? "Saved" : "Save draft"}</button>
        </div>
      )}
      <div className="row" style={{ marginTop: 16 }}><button className="linkish small" onClick={() => void act.pollIssuer()}>Refresh status</button><button className="btn sm" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

function Studio() {
  const [password, setPassword] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => { setPreview(new URLSearchParams(location.search).get("view") === "workflows"); }, []);
  const [access, setAccess] = useState(false);
  const { gate, offlineWhy, act, session } = useLive();
  if (gate === "loading") return <div className="s-boot live-boot" lang="en" role="status"><span className="spin" aria-hidden="true" /><span>Loading Studio…</span></div>;
  if (gate === "signin" && !preview) return <SignIn onPreview={() => setPreview(true)} />;
  if (gate === "offline") return <Center><div lang="en"><h3>Studio is unavailable</h3><p className="muted">We couldn’t load Studio ({offlineWhy}). Try again in a moment.</p><button className="btn" onClick={() => act.boot()}>Try again</button></div></Center>;
  return <><WorkflowCabinet account={<><AdminLinks />{session?.method === "wallet" && <button className="linkish" onClick={() => setPassword(true)}>Set Studio password</button>}<LogoutButton /></>} onSignIn={() => setPreview(false)}
    onAccess={() => setAccess(true)} />
    {password && session?.method === "wallet" && <StudioPassword setupFor={session.address} onClose={() => setPassword(false)} />}
    {access && gate === "ready" && <Application onClose={() => setAccess(false)} />}</>;

}

export default function Page() {
  return <LiveProvider><Studio /></LiveProvider>;
}
