"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CopyProgrammePrompt, ProgrammeStatus, useProgrammes } from "./ProgrammeControls";
import { withEnglishProgrammeCopy } from "./programme-copy";
import { programmeApplication, programmeCategory, programmeIssuer, programmePath, programmePrice, type Programme } from "./programme";

function readCatalogue(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("items" in payload) || !Array.isArray(payload.items)) {
    throw new Error("Invalid catalogue response");
  }
  return (payload.items as Programme[]).map(withEnglishProgrammeCopy);
}

export default function ProgrammesPage() {
  const { state, retry } = useProgrammes("/public/methodologies", readCatalogue);
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    function readFragment() {
      try {
        setSelectedId(decodeURIComponent(window.location.hash.slice(1)));
      } catch {
        setSelectedId("");
      }
    }
    readFragment();
    window.addEventListener("hashchange", readFragment);
    return () => window.removeEventListener("hashchange", readFragment);
  }, []);

  useEffect(() => {
    if (state.status === "ready" && selectedId) document.getElementById(selectedId)?.scrollIntoView();
  }, [selectedId, state.status]);

  return <section className="programme-container programme-catalogue">
    <div className="programme-intro">
      <h1>Certification programmes<span className="period" aria-hidden="true">.</span></h1>
      <p>Compare assessment programmes for your agent.</p>
    </div>
    <div className="programme-index"><span>All programmes</span></div>

    {state.status === "loading" && <p role="status">Loading programmes…</p>}
    {(state.status === "error" || state.status === "missing") && <div className="programme-feedback">
      <p role="alert">Could not load programmes.</p>
      <button className="programme-button" type="button" onClick={retry}>Try again</button>
    </div>}
    {state.status === "ready" && (state.data.length === 0
      ? <p>No published programmes yet.</p>
      : <div className="programme-grid">
          {state.data.map(item => {
            const application = programmeApplication(item);
            const price = programmePrice(item);
            return <article className="programme-card" id={item.id} key={item.id}
              data-selected={selectedId === item.id || undefined}>
              <div className="programme-card-meta">
                <span className="programme-label">{programmeCategory(item)}</span>
                <ProgrammeStatus status={item.status} accreditationState={item.accreditationState} />
              </div>
              <div className="programme-identity">
                <h2>{item.name}</h2>
                <p className="programme-muted">Issuer: {programmeIssuer(item)}</p>
                {item.assessmentVersion && <p className="programme-muted">Version {item.assessmentVersion}</p>}
              </div>
              <p>{item.summary}</p>
              <div className="programme-price">
                <strong>{price ?? "Contact for pricing"}</strong>
                {price && <p className="programme-muted">{item.agentAssessment ? "Paid to AX1 for one verdict" : "One-time assessment fee"}</p>}
              </div>
              <p className="programme-muted">Revocable Agent Certificate</p>
              <div className="programme-card-actions">
                <Link className="programme-button" href={programmePath(item.id, item.versionId)} aria-label={`View details for ${item.name}`}>
                  View details
                </Link>
                {!item.agentAssessment && <a className="programme-button programme-apply" href={application.href} aria-label={`${application.label} for ${item.name}`}>
                  {application.label}
                </a>}
                <CopyProgrammePrompt programme={item} />
              </div>
            </article>;
          })}
        </div>
    )}
  </section>;
}
