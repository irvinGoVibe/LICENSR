"use client";

import { useState, type FormEvent } from "react";
import { formatUtc } from "@/content/certificate-status";
import { readProofCheckpoint, statusLabels, type ProofCheckpoint } from "./verification";
import styles from "./proof.module.css";

interface ProofVerificationProps {
  checkpoint: ProofCheckpoint;
  verifyUrl: string;
  uid: string;
  digest: string;
}

export function ProofVerification({ checkpoint, verifyUrl, uid, digest }: ProofVerificationProps) {
  const [result, setResult] = useState(checkpoint);
  const [phase, setPhase] = useState<"initial" | "checking" | "checked" | "failed">("initial");

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === "checking") return;
    setPhase("checking");

    try {
      const response = await fetch(verifyUrl, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      if (!response.ok) throw new Error("Verification is unavailable");
      setResult(readProofCheckpoint(await response.json(), uid, digest, new Date().toISOString()));
      setPhase("checked");
    } catch {
      setPhase("failed");
    }
  }

  const status = result.status === "valid" && phase !== "checked" ? "Valid when checked" : statusLabels[result.status];
  const manifest = result.manifestMatches === null ? "Unavailable" : result.manifestMatches ? "Matches" : "Does not match";

  return (
    <div className={styles.verification}>
      <h3>Certificate status</h3>
      <div aria-live="polite" aria-atomic="true" className={styles.reading}>
        <span className={styles.statusValue} data-valid={result.status === "valid"}>{status}</span>
        <p>Checked <time dateTime={result.checkedAt}>{formatUtc(result.checkedAt)}</time></p>
        {result.status === "valid" && (
          <p>{result.chainExpiresAt ? `Chain expires ${formatUtc(result.chainExpiresAt)}` : "No fixed expiry"}</p>
        )}
        {result.reason && <p>{result.reason}</p>}
        <p className={styles.manifestStatus}>Manifest hash <strong>{manifest}</strong></p>
        {phase === "checking" && <span className="sr-only">Checking the current certificate status.</span>}
        {phase === "failed" && <p className={styles.checkError}>Live check unavailable. Showing the last result.</p>}
      </div>
      <form action={verifyUrl} method="get" onSubmit={verify} className={styles.verifyAction}>
        <button className="button secondary" type="submit" disabled={phase === "checking"}>
          <span>{phase === "checking" ? "Checking…" : "Check live status"}</span>
          <span className="button-arrow" aria-hidden="true">↻</span>
        </button>
      </form>
    </div>
  );
}
