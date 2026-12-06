"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { TopBar } from "@/components/Shell";
import type { AppStatus } from "@/lib/model";

const STEPS: { s: AppStatus; label: string }[] = [
  { s: "draft", label: "Draft" },
  { s: "submitted", label: "Submitted" },
  { s: "review", label: "Under review" },
  { s: "approved", label: "Approved" },
];
const LABEL: Record<AppStatus, string> = { draft: "Draft", submitted: "Submitted", review: "Under review", clarify: "Clarification requested", approved: "Approved", rejected: "Rejected" };

export default function Application() {
  const { state, act, ready } = useStore();
  const router = useRouter();
  const app = state.application;
  const [f, setF] = useState({ name: app.name, contact: app.contact, area: app.area, links: app.links, experience: app.experience });

  useEffect(() => {
    if (ready && !state.wallet.signedIn) router.replace("/demo/login");
  }, [ready, state.wallet.signedIn, router]);
  useEffect(() => {
    setF({ name: app.name, contact: app.contact, area: app.area, links: app.links, experience: app.experience });
  }, [app.id, app.name, app.contact, app.area, app.links, app.experience]);

  const editable = app.status === "draft" || app.status === "clarify";
  const complete = Object.values(f).every((v) => v.trim().length > 1);
  const turn = app.status === "draft" || app.status === "clarify" || app.status === "rejected";

  const order: AppStatus[] = ["draft", "submitted", "review", "clarify", "approved"];
  const pos = order.indexOf(app.status);
  const lastAt = (s: AppStatus) => [...app.log].reverse().find((l) => l.status === s)?.at;

  return (
    <>
      <TopBar crumb={<>Issuer application <b>{app.id}</b></>} />
      <main className="page grid g-side-main">
        <div className="card" style={{ alignSelf: "start" }}>
          <h4>Application status</h4>
          <ol className="track">
            {STEPS.map((st) => {
              const i = order.indexOf(st.s);
              let cls = i < pos || (app.status === "approved" && st.s === "approved") ? "done" : "";
              if (st.s === app.status) cls = app.status === "approved" ? "done" : "now";
              if (app.status === "clarify" && st.s === "review") cls = "done";
              return (
                <li key={st.s} className={cls}>
                  {st.s === app.status ? <b>{st.label}</b> : st.label}
                  <span className="when">{st.s === "draft" ? (app.status === "draft" ? "Your action needed" : "") : lastAt(st.s) ?? ""}{st.s === "submitted" && lastAt("submitted") ? ` number ${app.id}` : ""}</span>
                </li>
              );
            })}
            {app.status === "clarify" && <li className="now"><b>Clarification requested</b><span className="when">{lastAt("clarify")} · Your action needed</span></li>}
            {app.status === "rejected" && <li className="now"><b>Rejected</b><span className="when">{lastAt("rejected")}</span></li>}
          </ol>
          {app.previous && app.previous.length > 0 && <><div className="sep" /><h4>Previous applications</h4>{app.previous.map((p) => <p key={p.id} className="small" style={{ margin: "0 0 6px" }}><b>{p.id}</b> · rejected {p.at}<br /><span className="muted">{p.reason}</span></p>)}</>}
          <div className="sep" />
          <p className="small muted" style={{ margin: 0 }}>The wallet signature on Base mainnet grants access to Studio. Certificate issuance requires its own signature.</p>
        </div>

        <div className="grid" style={{ alignContent: "start" }}>
          <div className="page-title" style={{ margin: 0 }}>
            <h3>Issuer application<span className="dot">.</span></h3>
            <span className={`badge ${turn ? "turn" : app.status === "approved" ? "ok" : ""}`}>{LABEL[app.status]}{turn && app.status !== "rejected" ? " · Your action needed" : ""}</span>
          </div>

          {app.status === "clarify" && app.question && <div className="msg"><b>Question from Licensr</b>{app.question}</div>}
          {app.status === "rejected" && (
            <div className="msg"><b>Application rejected</b>{app.reason} You can submit a new application. The previous decision remains in your history.
              <div style={{ marginTop: 10 }}><button className="btn sm primary" onClick={act.newApplication}>New application</button></div>
            </div>
          )}
          {app.status === "approved" && (
            <div className="markframe">
              <b style={{ fontSize: 17 }}>Application approved</b>
              <p className="small muted" style={{ margin: "6px 0 14px" }}>You can now open Studio. Issuance becomes available after package accreditation.</p>
              <div className="row"><Link className="btn signal" href="/demo">Open Studio</Link></div>
            </div>
          )}
          {(app.status === "submitted" || app.status === "review") && <div className="card small muted">Licensr is reviewing your application. Any decision or request for clarification will appear here.</div>}

          <form className="card grid g2" onSubmit={(e) => { e.preventDefault(); if (complete && editable) act.submitApplication(f); }}>
            <div className="field"><label htmlFor="name">Name or organization</label><input id="name" className="ctl" readOnly={!editable} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Maria Orlova, Pay Audit Lab" /></div>
            <div className="field"><label htmlFor="contact">Contact</label><input id="contact" className="ctl" readOnly={!editable} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} placeholder="Email address" /></div>
            <div className="field"><label htmlFor="area">Area of expertise</label><input id="area" className="ctl" readOnly={!editable} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Payment agents, x402" /></div>
            <div className="field"><label htmlFor="links">Links</label><input id="links" className={`ctl ${app.status === "clarify" ? "hl" : ""}`} readOnly={!editable} value={f.links} onChange={(e) => setF({ ...f, links: e.target.value })} placeholder="Methodology, publications" /></div>
            <div className="field" style={{ gridColumn: "1/-1" }}><label htmlFor="exp">Experience</label><textarea id="exp" className={`ctl ${app.status === "clarify" ? "hl" : ""}`} readOnly={!editable} value={f.experience} onChange={(e) => setF({ ...f, experience: e.target.value })} placeholder="Which agents have you assessed, and how?" /></div>
            {editable && (
              <div style={{ gridColumn: "1/-1", display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" }}>
                {!complete && <span className="hint">Complete all fields</span>}
                <button type="button" className="btn ghost" onClick={() => act.saveApplication(f)}>Save draft</button>
                <button type="submit" className="btn primary" disabled={!complete}>{app.status === "clarify" ? "Submit clarification" : "Submit application"}</button>
              </div>
            )}
          </form>
        </div>
      </main>
    </>
  );
}
