"use client";

import { useEffect, useState } from "react";
import { AX1_PROGRAMME, loadAx1Programme, verifyCertificateUrl } from "@/lib/publishedProgramme";

type Programme = Awaited<ReturnType<typeof loadAx1Programme>>;
type State = { phase: "loading" } | { phase: "ready"; value: Programme } | { phase: "error"; message: string };
const statusLabel = (status: string) => status.charAt(0).toUpperCase() + status.slice(1).replaceAll("_", " ");

export function Ax1Programme({ tab }: { tab: "Results" | "Rules" | "Certificates" }) {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    loadAx1Programme(request.signal).then(value => {
      if (!request.signal.aborted) setState({ phase: "ready", value });
    }, error => {
      if (!request.signal.aborted) setState({ phase: "error", message: error instanceof Error ? error.message : "Unable to load Verify records." });
    });
    return () => request.abort();
  }, [attempt]);

  if (state.phase === "loading") return <p role="status">Loading the published programme…</p>;
  if (state.phase === "error") return <p role="alert">{state.message}{" "}
    <button className="linkish" onClick={() => { setState({ phase: "loading" }); setAttempt(n => n + 1); }}>Retry</button>{" · "}
    <a href={AX1_PROGRAMME.issuerUrl}>Open issuer in Verify</a>
  </p>;

  const { uid, status, programme, certificates } = state.value;
  if (tab === "Rules") return <>
    <h3>Assessment criteria</h3>
    {programme.interface && <p>{programme.interface}</p>}
    <p>{programme.scoring}</p>
    {programme.criteria.map(criterion => <article className="wc-record" key={criterion.key}>
      <b>{criterion.title}</b>
      <p>Pass threshold {criterion.min} of {criterion.max}</p>
      {programme.checks.filter(check => check.key === criterion.key).map(check => <p key={check.pass}>{check.pass}</p>)}
    </article>)}
  </>;

  return <>
    {tab === "Certificates" && <article className="wc-record">
      <div className="wc-line"><b>Master Certificate</b><span className="wc-status">{statusLabel(status)}</span></div>
      <p>Base · EAS · Version {programme.assessmentVersion}</p>
      <a className="wc-uid" href={`https://base.easscan.org/attestation/view/${uid}`} target="_blank" rel="noreferrer">{uid}</a>
    </article>}
    <h3>{tab === "Results" ? "Published assessment results" : "Agent Certificates"}</h3>
    {certificates.length === 0 && <p>No Agent Certificates are listed for this programme in Verify.</p>}
    {certificates.map(certificate => <article className="wc-record" key={certificate.uid}>
      <div className="wc-line"><b>Agent #{certificate.tokenId}</b><span className="wc-status">{statusLabel(certificate.status)}</span></div>
      <a href={verifyCertificateUrl(certificate.uid)} className="linkish" target="_blank" rel="noreferrer">Verify Agent Certificate</a>
    </article>)}
  </>;
}
