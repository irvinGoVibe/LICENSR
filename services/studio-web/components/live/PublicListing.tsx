"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  api, errorText, formatUsdc, LISTING_MAX_MICROS, LISTING_SUMMARY_MAX, parseUsdcMicros, usdcAmount,
  type Listing, type WorkflowProject,
} from "@/lib/api";

export function PublicListing({ project }: { project: WorkflowProject }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [selected, setSelected] = useState("");
  const [price, setPrice] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [purpose, setPurpose] = useState("");
  const [requirements, setRequirements] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    api.listing(project.id).then(value => {
      if (!current) return;
      setListing(value);
      setSelected(value.publishedDigest ?? value.versions.find(version => version.canPublish)?.digest ?? "");
      setPrice(value.priceMicros === null ? "" : usdcAmount(value.priceMicros));
      setTitle(value.publicTitle ?? "");
      setSummary(value.summary ?? "");
      setPurpose(value.purpose ?? "");
      setRequirements(value.requirements ?? "");
    }).catch(error => { if (current) setError(errorText(error)); });
    return () => { current = false; };
  }, [project.id, retry]);

  const version = listing?.versions.find(item => item.digest === selected);
  const priceMicros = parseUsdcMicros(price);
  const validPrice = priceMicros !== null && priceMicros >= 10_000 && priceMicros <= LISTING_MAX_MICROS;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const publish = submitter?.getAttribute("value") === "publish";
    if (busy || !validPrice || !summary.trim() || (publish && !version?.canPublish)) return;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const saved = await api.saveListing(project.id, { priceMicros, summary: summary.trim(), publicTitle: title.trim() || null,
        purpose: purpose.trim() || null, requirements: requirements.trim() || null });
      setListing(saved);
      if (publish) setListing(await api.publishListing(project.id, selected));
      setFeedback(publish ? "Selected version published." : "Draft saved.");
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function unpublish() {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      setListing(await api.unpublishListing(project.id));
      setFeedback("Programme unpublished.");
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  if (!listing) return error ? <p role="alert">{error}{" "}
    <button type="button" className="linkish" onClick={() => { setError(""); setRetry(value => value + 1); }}>Retry</button>
  </p> : <p role="status">Loading public listing…</p>;

  return <div className="wc-listing">
    <form className="wc-form" onSubmit={save}>
      <h3>Public listing</h3>
      <label>Assessment version
        <select className="ctl" value={selected} onChange={event => { setSelected(event.target.value); setFeedback(""); }} disabled={busy}>
          <option value="">Select a submitted version</option>
          {listing.versions.map(item => <option value={item.digest} key={item.digest} disabled={!item.canPublish}>
            {item.assessmentVersion} · Revision {item.revision}{item.digest === listing.publishedDigest ? " · Live" : ""}
          </option>)}
        </select>
      </label>
      {!listing.versions.length && <p className="wc-meta">Submit a verified package before publishing a version.</p>}
      <label>Public title<input className="ctl" maxLength={200} placeholder={project.name} value={title} onChange={event => setTitle(event.target.value)} disabled={busy} /></label>
      <label>Short description<textarea className="ctl" required maxLength={LISTING_SUMMARY_MAX} rows={3} value={summary} onChange={event => setSummary(event.target.value)} disabled={busy} /></label>
      <label>Assessment fee (USDC)<input className="ctl" required inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} disabled={busy} /></label>
      {price && !validPrice && <p className="wc-meta">Enter 0.01 to 1,000 USDC with up to two decimals.</p>}
      <label>What this proves <span className="wc-meta">(optional)</span>
        <textarea className="ctl" maxLength={2000} rows={3} value={purpose} onChange={event => setPurpose(event.target.value)} disabled={busy} />
      </label>
      <label>Requirements for applicants <span className="wc-meta">(optional)</span>
        <textarea className="ctl" maxLength={2000} rows={3} value={requirements} onChange={event => setRequirements(event.target.value)} disabled={busy} />
      </label>
      <div className="wc-actions">
        <button className="btn sm" disabled={busy || !validPrice || !summary.trim()}>Save draft</button>
        <button className="btn primary sm" value="publish" disabled={busy || !version?.canPublish || !validPrice || !summary.trim()}>Publish version</button>
        {listing.published && <button className="btn sm" type="button" disabled={busy} onClick={() => void unpublish()}>Unpublish programme</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status">{feedback}</p>
    </form>
    <div className="wc-record wc-listing-preview">
      <h3>Card preview</h3>
      <b>{title.trim() || project.name}</b>
      {version && <p className="wc-meta">Version {version.assessmentVersion}</p>}
      {summary && <p>{summary}</p>}
      {validPrice && <p><strong>{formatUsdc(priceMicros)}</strong> per assessment</p>}
      {version?.masterCertificateUid && <p>Master Certificate <a className="linkish" href={`https://base.easscan.org/attestation/view/${version.masterCertificateUid}`}>{version.masterCertificateUid}</a></p>}
      {version?.publicUrl && <p><a className="linkish" href={version.publicUrl}>View published version</a></p>}
    </div>
  </div>;
}
