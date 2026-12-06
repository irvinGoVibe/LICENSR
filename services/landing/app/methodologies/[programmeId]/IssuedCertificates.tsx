"use client";

import { useEffect, useState } from "react";
import { accreditationUrl, publicVerifyUrl, type Programme } from "../programme";

type Certificate = {
  uid: string;
  agentId: string | null;
  issuedAt: number | null;
  expiresAt: number;
  status: "valid" | "revoked" | "expired";
};

type CertificatePage = {
  masterCertificateUid: string;
  assessmentId: string;
  assessmentVersion: string;
  items: Certificate[];
  next: string | null;
};

const statusLabel = { valid: "Valid", revoked: "Revoked", expired: "Expired" };
const formatDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export function IssuedCertificates({ programme }: { programme: Programme }) {
  const { masterCertificateUid, assessmentId, assessmentVersion } = programme;
  const [page, setPage] = useState<CertificatePage | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(Boolean(masterCertificateUid));

  useEffect(() => {
    if (!masterCertificateUid) return;
    const controller = new AbortController();
    const { signal } = controller;
    const base = `/master-certificates/${encodeURIComponent(masterCertificateUid)}/agent-certificates`;
    const endpoint = cursor === null ? base : `${base}?after=${encodeURIComponent(cursor)}`;

    async function load() {
      try {
        const response = await fetch(endpoint, { signal, cache: "no-store" });
        if (!response.ok) throw new Error("Certificate lookup failed");
        const result: CertificatePage = await response.json();
        if (result.masterCertificateUid?.toLowerCase() !== masterCertificateUid?.toLowerCase() ||
          (assessmentId && result.assessmentId !== assessmentId) ||
          (assessmentVersion && result.assessmentVersion !== assessmentVersion) ||
          !Array.isArray(result.items)) throw new Error("Certificate lookup returned a different version");
        if (!signal.aborted) setPage(previous => ({
          ...result, items: cursor ? [...(previous?.items ?? []), ...result.items] : result.items,
        }));
      } catch {
        if (!signal.aborted) setError(true);
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [assessmentId, assessmentVersion, cursor, masterCertificateUid, retry]);

  return <section className="programme-issued">
    <h2>Issued certificates</h2>
    {masterCertificateUid ? <>
      <p className="programme-muted"><a href={accreditationUrl(masterCertificateUid)} target="_blank" rel="noopener">View Master Certificate on EAS ↗</a></p>
      {page && page.next === null && <p className="programme-count">{page.items.length} {page.items.length === 1 ? "certificate" : "certificates"} issued</p>}
      {!!page?.items.length && <ul className="programme-certificates">
        {page.items.map(record => <li key={record.uid}>
          <div><strong>{record.agentId || "Agent Certificate"}</strong>
            <p className="programme-muted">
              {statusLabel[record.status]}
              {record.issuedAt !== null && ` · Issued ${formatDate.format(record.issuedAt * 1000)}`}
              {record.expiresAt > 0 && ` · Expiry ${formatDate.format(record.expiresAt * 1000)}`}
            </p>
          </div>
          <a className="programme-button" href={new URL(`/certificates/${encodeURIComponent(record.uid)}/verify`, publicVerifyUrl).href}
            aria-label={`Verify certificate ${record.uid}`}>Verify ↗</a>
        </li>)}
      </ul>}
      {busy && <p role="status">Loading certificates…</p>}
      {error && <div className="programme-feedback"><p role="alert">Could not load certificates for this version.</p>
        <button className="programme-button" onClick={() => { setError(false); setBusy(true); setRetry(value => value + 1); }}>Try again</button>
      </div>}
      {page?.next && !busy && !error && <button className="programme-button" onClick={() => { setBusy(true); setCursor(page.next); }}>Load more</button>}
    </> : <p>Awaiting the Master Certificate for this version.</p>}
  </section>;
}
