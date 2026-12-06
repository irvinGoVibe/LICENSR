"use client";

import { useEffect, useState } from "react";

const formatCount = new Intl.NumberFormat("en-US");

export function CertificatePresentations() {
  const [presented, setPresented] = useState<number | "unavailable" | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCount() {
      try {
        const response = await fetch("/receipts/presentations", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (!response.ok) throw new Error("Presentation count is unavailable");
        const data: { presented: number } = await response.json();
        if (!Number.isSafeInteger(data.presented) || data.presented < 0) {
          throw new Error("Invalid presentation count");
        }
        if (!controller.signal.aborted) setPresented(data.presented);
      } catch {
        if (!controller.signal.aborted) setPresented("unavailable");
      }
    }

    void loadCount();
    return () => controller.abort();
  }, []);

  const hasCount = typeof presented === "number";

  return (
    <div className="stat onchain__figure onchain__figure--presentations">
      <dt className="stat__label">
        Presentations
        <span className="onchain__presentation-note">In confirmed Base batches</span>
      </dt>
      <dd className="stat__num" aria-live="polite">
        {hasCount ? formatCount.format(presented) : (
          <span className="onchain__status">{presented === null ? "Loading" : "Unavailable"}</span>
        )}
      </dd>
    </div>
  );
}
