"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { acceptingVersion, proposalState } from "@/lib/model";

// Plays the parties the issuer does not control: Licensr admin, the assistant over MCP,
// the stand and the certificant. Not part of the product UI.
export function DemoPanel() {
  const { state, act, ready } = useStore();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  if (!ready) return null;
  const a = state.application.status;
  const sub = state.submission.status;
  const running = state.certificants.some((c) => c.status === "running");
  const acc = acceptingVersion(state);
  const pool = acc === state.versionN ? state.intake.invites : state.released.find((v) => v.n === acc)?.invites ?? [];
  const freeInvite = pool.some((i) => i.status === "new");
  const issued = state.certificants.some((c) => c.status === "issued");
  const unsignaled = state.certificants.some((c) => c.status === "issued" && !c.signal);
  const pending = state.proposals.find((p) => p.status === "pending");
  const livePending = pending && proposalState(state, pending, Date.now()) === "live";
  const canPropose = state.mcp.some((c) => c.scopes.includes("project:propose"));

  return (
    <aside className={`demo ${open ? "" : "closed"}`} aria-label="Demo panel">
      <header onClick={() => setOpen(!open)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(!open)}>
        <span className="dotlive" /> <b>Demo</b> {open && <span style={{ color: "#A9AEB8", fontSize: 12 }}>Simulation controls</span>}
        <span className="k">{open ? "Hide" : "Show"}</span>
      </header>
      {open && (
        <div className="body">
          <div>
            <h5>Licensr: issuer application</h5>
            <div className="row">
              <button disabled={a !== "submitted"} onClick={act.adminReview}>Start review</button>
              <button disabled={a !== "review" && a !== "submitted"} onClick={act.adminClarify}>Request clarification</button>
              <button disabled={a !== "review" && a !== "submitted"} onClick={act.adminApprove}>Approve</button>
              <button disabled={a !== "review" && a !== "submitted"} onClick={act.adminReject}>Reject</button>
            </div>
          </div>
          <div>
            <h5>MCP Assistant</h5>
            <div className="row">
              <button disabled={a !== "approved" || state.mcp.length > 0} onClick={() => router.push("/demo/authorize?client=Claude")}>Connect Claude</button>
              <button disabled={a !== "approved" || !canPropose || !!livePending} title={canPropose ? undefined : "Connect a client with project:propose permission"} onClick={act.mcpPropose}>propose_change</button>
              {pending && <button onClick={() => router.push(`/confirm/${pending.token}`)}>Open confirmation link</button>}
            </div>
          </div>
          <div>
            <h5>Licensr: package</h5>
            <div className="row">
              <button disabled={sub !== "submitted"} onClick={act.adminTakePackage}>Start review</button>
              <button disabled={sub !== "submitted" && sub !== "review"} onClick={act.adminReturnPackage}>Return for revision</button>
              <button disabled={sub !== "submitted" && sub !== "review"} onClick={act.adminAccredit}>Accredit</button>
            </div>
          </div>
          <div>
            <h5>Certificant and test stand</h5>
            <div className="row">
              <button disabled={acc === null} onClick={() => act.agentArrives("address")}>Agent arrives via sandbox</button>
              <button disabled={acc === null || !freeInvite} onClick={() => act.agentArrives("invite")}>Agent uses invitation</button>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <button disabled={!running} onClick={() => act.finishAttestation("passed")}>Passed</button>
              <button disabled={!running} onClick={() => act.finishAttestation("failed")}>Failed</button>
              <button disabled={!running} onClick={() => act.finishAttestation("insufficient")}>Insufficient evidence</button>
            </div>
          </div>
          <div>
            <h5>Acceptor and monitoring</h5>
            <div className="row">
              <button disabled={!issued} onClick={act.acceptorCheck}>Run acceptor check</button>
              <button disabled={!unsignaled} onClick={act.raiseSignal}>Report a violation</button>
            </div>
          </div>
          <div>
            <h5>Demo presets</h5>
            <div className="row">
              <button onClick={() => { act.preset("veteran"); router.push("/demo"); }}>Experienced issuer</button>
              <button onClick={() => { act.preset("approved"); router.push("/demo"); }}>Approved</button>
              <button onClick={() => { act.preset("ready"); router.push("/demo"); }}>Ready to submit</button>
              <button onClick={() => { act.preset("accredited"); router.push("/demo"); }}>Accredited</button>
              <button onClick={() => { act.preset("intake"); router.push("/demo"); }}>Intake open</button>
              <button onClick={() => { act.reset(); router.push("/demo/login"); }}>Start over</button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
