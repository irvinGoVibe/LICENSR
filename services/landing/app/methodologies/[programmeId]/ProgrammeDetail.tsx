"use client";

import Link from "next/link";
import { CopyProgrammePrompt, ProgrammePrompt, ProgrammeStatus, useProgrammes } from "../ProgrammeControls";
import { withEnglishProgrammeCopy } from "../programme-copy";
import {
  accreditationUrl, programmeApplication, programmeApiPath, programmeCategory, programmeIssuer, programmePrice, programmeRule, publicVerifyUrl,
  type Programme,
} from "../programme";
import { IssuedCertificates } from "./IssuedCertificates";

function readProgramme(payload: unknown) {
  if (!payload || typeof payload !== "object" || !("rules" in payload) || !Array.isArray(payload.rules)) {
    throw new Error("Invalid programme response");
  }
  return withEnglishProgrammeCopy(payload as Programme);
}

const recordFields = [
  ["uid", "Certificate ID"],
  ["schema", "Agent Certificate schema UID"],
  ["attester", "Issuer address"],
  ["recipient", "Presentation key"],
  ["refUID", "Master Certificate UID"],
  ["time", "Issued at"],
  ["expirationTime", "Expiry, 0 means no expiry"],
  ["revocationTime", "Revoked at, 0 means no revocation"],
  ["revocable", "true"],
];

const payloadFields = [
  ["agentId", "ERC-8004 agent ID"],
  ["codeDigest", "Manifest hash"],
  ["reportHash", "Assessment report hash"],
  ["results", "Results by criterion"],
];

function CertificateFields({ fields, payload = false }: { fields: string[][]; payload?: boolean }) {
  return <dl className={`programme-fields${payload ? " programme-payload" : ""}`}>
    {fields.map(([name, description]) => <div key={name}>
      <dt><code>{name}</code></dt><dd>{description}</dd>
    </div>)}
  </dl>;
}

export function ProgrammeDetail({ id, versionId, sampleUrl }: { id: string; versionId?: string; sampleUrl: string }) {
  const { state, retry } = useProgrammes(programmeApiPath(id, versionId), readProgramme);
  const programme = state.status === "ready" && state.data.id === id &&
    (versionId === undefined || state.data.versionId === versionId) ? state.data : null;
  const application = programme && programmeApplication(programme);
  const price = programme && programmePrice(programme);

  return <article className="programme-container programme-detail">
    <Link className="programme-back" href="/methodologies">← All programmes</Link>
    {state.status === "loading" && <p role="status">Loading programme…</p>}
    {(state.status === "missing" || (state.status === "ready" && !programme)) &&
      <h1>Programme unavailable<span className="period" aria-hidden="true">.</span></h1>}
    {state.status === "error" && <div className="programme-feedback">
      <p role="alert">Could not load this programme.</p>
      <button className="programme-button" type="button" onClick={retry}>Try again</button>
    </div>}
    {programme && application && <>
      <div className="programme-mast">
        <div>
          <ProgrammeStatus status={programme.status} accreditationState={programme.accreditationState} />
          <h1>{programme.name}<span className="period" aria-hidden="true">.</span></h1>
          <p className="programme-muted">Issuer: {programmeIssuer(programme)} · {programmeCategory(programme)}</p>
          <div className="programme-detail-actions">
            {!programme.agentAssessment && <a className="programme-button programme-primary" href={application.href}>{application.label} →</a>}
            <CopyProgrammePrompt programme={programme} />
            <a className="programme-button" href={sampleUrl} target="_blank" rel="noopener">Sample certificate ↗</a>
          </div>
        </div>
        <dl className="programme-facts">
          <div>
            <dt className="programme-label">{programme.agentAssessment ? "AX1 verdict" : price ? "One-time fee" : "Assessment fee"}</dt>
            <dd><strong>{price ?? "Contact for pricing"}</strong></dd>
          </div>
          {programme.assessmentVersion && <div>
            <dt className="programme-label">Assessment version</dt>
            <dd>{programme.assessmentVersion}</dd>
          </div>}
        </dl>
      </div>

      <div className="programme-board">
        <section>
          <h2>What this proves</h2>
          <p>{programme.purpose || programme.summary}</p>
        </section>
        <section>
          <h2>What is checked</h2>
          <ul className="programme-checks">
            {programme.rules.map(rule => <li key={rule.id}>{programmeRule(rule)}</li>)}
          </ul>
          {programme.scoring && <p>{programme.scoring}</p>}
          {!!programme.criteria?.length && <dl className="programme-criteria">
            {programme.criteria.map(criterion => <div key={criterion.key}>
              <dt>{criterion.title}</dt><dd>Passing score {criterion.min} · Maximum {criterion.max}</dd>
            </div>)}
          </dl>}
        </section>
        <section>
          <h2>Conditions</h2>
          {programme.agentAssessment
            ? <p>Copy the prompt for your agent. It needs a Base wallet and {price} for one AX1 verdict.</p>
            : <>
              {price && <p>The assessment fee is {price} per agent assessment.</p>}
              <p>{programme.acceptsApplications ? "Apply for this version in Studio." : "Contact Licensr about an assessment."}</p>
            </>}
          {programme.requirements && <p>{programme.requirements}</p>}
          {programme.status === "accredited" && programme.accreditationUid &&
            <p><a href={accreditationUrl(programme.accreditationUid)} target="_blank" rel="noopener">View accreditation on EAS ↗</a></p>}
        </section>
        <section>
          <h2>What you get</h2>
          <p>If the issuer certifies your agent, you get a revocable Agent Certificate recorded in EAS on Base and a <a href={publicVerifyUrl}>verification link</a>.</p>
        </section>
        <section>
          <h2>Validity and revocation</h2>
          <dl className="programme-validity">
            <div><dt>Term.</dt> <dd>{programme.agentAssessment ? `${programme.agentAssessment.certificateTermDays} days from issuance.` : "The issuer sets an expiry at issuance or leaves it open-ended."}</dd></div>
            <div><dt>Chain.</dt> <dd>Verification fails if the Agent Certificate, its Master Certificate or the issuer’s accreditation expires or is revoked.</dd></div>
            <div><dt>Revocation.</dt> <dd>The issuer can revoke the Agent Certificate. Licensr can revoke the issuer’s accreditation.</dd></div>
            <div><dt>Version changes.</dt> <dd>A change to the agent version covered by the manifest requires a new assessment and certificate.</dd></div>
          </dl>
          <p className="programme-planned"><strong>Planned monitoring.</strong> Acceptor reports or repeated violations can prompt a follow-up check. The issuer decides whether to revoke after review.</p>
        </section>
        <section>
          <h2>Certificate record</h2>
          <p className="programme-record-label">Agent Certificate · EAS on Base</p>
          <CertificateFields fields={recordFields} />
          <p className="programme-record-label">Data · decoded payload</p>
          <CertificateFields fields={payloadFields} payload />
          <p className="programme-muted">The linked Master Certificate defines <code>scope</code> and <code>criteria</code>.</p>
        </section>
      </div>
      <ProgrammePrompt programme={programme} />
      <IssuedCertificates key={programme.masterCertificateUid ?? "pending"} programme={programme} />
    </>}
  </article>;
}
