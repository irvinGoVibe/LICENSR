"use client";

import { useEffect, useRef, useState } from "react";
import { useLive } from "@/lib/live";
import { formatUsdc, LISTING_MAX_MICROS, LISTING_SUMMARY_MAX, parseUsdcMicros, STEP_LABEL, usdcAmount, type Listing } from "@/lib/api";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "");
/** Only http(s) links from the server become clickable. */
const safeUrl = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);
const PRICE_ERR = "Enter a price from 0.01 to 1,000 USDC, with up to two decimal places.";
const STATUS_LABEL: Record<NonNullable<Listing["status"]>, string> = { in_review: "Under review", accredited: "Accredited" };

/** Published state, date, accreditation status and the public link. */
function ListingState({ L }: { L: Listing }) {
  const url = safeUrl(L.publicUrl);
  return (
    <>
      <div className="row">
        <span className={`badge ${L.published ? "ok" : ""}`}>{L.published ? "Published" : "Unpublished"}</span>
        {L.published && L.publishedAt && <span className="small muted">Published {when(L.publishedAt)}</span>}
        {L.status && <span className={`badge ${L.status === "accredited" ? "ok" : ""}`}>{STATUS_LABEL[L.status]}</span>}
      </div>
      {L.priceMicros != null && <p className="lprice"><b>{formatUsdc(L.priceMicros)}</b> <span className="small muted">per assessment</span></p>}
      {L.summary && <p className="small lsummary">{L.summary}</p>}
      {L.published && url && <a className="linkish small" href={url} target="_blank" rel="noopener noreferrer">View public listing</a>}
    </>
  );
}

/** Chat card: the current listing, read from the open project. */
export function ListingCard() {
  const { b } = useLive();
  if (!b) return null;
  if (!b.listing) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>The listing is unavailable. Try again in a moment.</p></div>;
  return <div className="ccard llisting"><ListingState L={b.listing} /><p className="cnote">Edit the price and description in the Listing tab.</p></div>;
}

/** Right panel Listing tab: price in USDC, short summary, publish or unpublish on the Licensr site. */
export function ListingPanel() {
  const { b, act, busy, lastError } = useLive();
  const L = b?.listing ?? null;
  const [price, setPrice] = useState(() => (L?.priceMicros != null ? usdcAmount(L.priceMicros) : ""));
  const [summary, setSummary] = useState(() => L?.summary ?? "");
  const [dirty, setDirty] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  // What the fields hold right now, for code that resumes after an await
  const current = useRef({ price, summary });
  current.current = { price, summary };
  // The server copy wins until the issuer starts typing: polling must not erase a draft
  const stamp = `${L?.updatedAt ?? ""}|${L?.priceMicros ?? ""}|${L?.summary ?? ""}`;
  useEffect(() => {
    if (dirty) return;
    setPrice(L?.priceMicros != null ? usdcAmount(L.priceMicros) : "");
    setSummary(L?.summary ?? "");
  }, [stamp]);
  if (!b) return null;
  if (!L) return (
    <div className="ccard">
      <p className="cnote" style={{ margin: 0 }} role="status">The listing is unavailable. Try again in a moment.</p>
      <div className="row" style={{ marginTop: 8 }}><button className="btn sm" disabled={!!busy} onClick={() => act.refresh()}>Try again</button></div>
    </div>
  );

  const micros = price.trim() ? parseUsdcMicros(price) : null;
  const priceErr = !price.trim() ? "Enter a price."
    : micros === null || micros < 10_000 || micros > LISTING_MAX_MICROS ? PRICE_ERR
    : null;
  const text = summary.trim();
  const sumErr = !text ? "Write a short description." : text.length > LISTING_SUMMARY_MAX ? `Use ${LISTING_SUMMARY_MAX} characters or fewer.` : null;
  const valid = !priceErr && !sumErr && micros !== null;
  const submitted = b.step.step === "submitted";
  const hasSaved = L.priceMicros != null && !!L.summary;

  const edit = (f: () => void) => { f(); setDirty(true); setSaved(false); setFailed(false); };
  const pid = b.project.id;
  const save = async () => {
    if (!valid || micros === null) return false;
    setFailed(false);
    const sent = { price, summary };
    const r = await act.saveListing(pid, micros, text, true);
    if (!r) { setFailed(true); return false; }
    // Typed while the request was in flight: keep the new input and leave it unsaved
    if (current.current.price !== sent.price || current.current.summary !== sent.summary) return true;
    setDirty(false); setSaved(true);
    setPrice(r.priceMicros != null ? usdcAmount(r.priceMicros) : sent.price); setSummary(r.summary ?? text);
    return true;
  };
  const publish = async () => {
    setFailed(false); setSaved(false);
    if (dirty && !(await save())) return;
    if (!act.isActive(pid)) { act.listingCancelled(pid); return; } // another methodology was opened during the save: publish nothing
    if (!(await act.publishListing(pid))) setFailed(true);
  };
  const unpublish = async () => { setFailed(false); setSaved(false); if (!(await act.unpublishListing(pid))) setFailed(true); };

  const blocked = !L.published && (!submitted ? `Submit the package to Licensr before publishing. Current step: ${STEP_LABEL[b.step.step]}.`
    : dirty ? (valid ? null : "Enter a valid price and description.")
    : !hasSaved ? "Set a price and description first." : null);

  return (
    <>
      <div className={`next ${L.published ? "" : submitted ? "on" : ""}`}>
        <b>Public listing</b>
        <p className="small muted" style={{ margin: "4px 0 10px" }}>Agents can see the methodology’s description, rules, and assessment price in the Licensr catalog.</p>
        <ListingState L={L} />
      </div>

      <form className="lform llisting-form" style={{ marginTop: 0 }} onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        <label className="lfield">
          <span>Assessment price</span>
          <span className="lprice-in">
            <input className="ctl mono" inputMode="decimal" autoComplete="off" placeholder="10.00" value={price} aria-invalid={dirty && !!priceErr} aria-describedby="listing-price-hint"
              onChange={(e) => edit(() => setPrice(e.target.value))} />
            <span className="small muted">USDC</span>
          </span>
          <span id="listing-price-hint" className={`small ${dirty && priceErr ? "lerr" : "muted"}`}>{dirty && priceErr ? priceErr : micros !== null && !priceErr ? `${formatUsdc(micros)} per assessment` : "0.01 to 1,000 USDC per assessment"}</span>
        </label>
        <label className="lfield">
          <span>Short description</span>
          <textarea className="ctl" rows={4} maxLength={LISTING_SUMMARY_MAX} value={summary} placeholder="What does this methodology assess, and which agents is it for?" aria-invalid={dirty && !!sumErr} aria-describedby="listing-summary-hint"
            onChange={(e) => edit(() => setSummary(e.target.value))} />
          <span id="listing-summary-hint" className="lcount small"><span className={dirty && sumErr ? "lerr" : "muted"}>{dirty && sumErr ? sumErr : "Shown in the public catalog."}</span><span className={summary.length > LISTING_SUMMARY_MAX - 20 ? "" : "muted"} aria-label={`${summary.length} of ${LISTING_SUMMARY_MAX} characters`}>{summary.length} / {LISTING_SUMMARY_MAX}</span></span>
        </label>

        {failed && lastError && <p className="s-warn" role="alert">{lastError}</p>}
        {saved && !dirty && <p className="cnote" role="status" style={{ margin: 0 }}>{L.published ? "Saved. The public listing is up to date." : "Saved."}</p>}

        <div className="row">
          <button type="submit" className="btn sm" disabled={!dirty || !valid || !!busy}>Save</button>
          {L.published
            ? <button type="button" className="btn sm" disabled={!!busy} onClick={() => void unpublish()}>Unpublish</button>
            : <button type="button" className="btn sm primary" disabled={!!blocked || !!busy} aria-describedby={blocked ? "listing-blocked" : undefined} onClick={() => void publish()}>Publish</button>}
        </div>
        {blocked && <p id="listing-blocked" className="cnote" style={{ margin: 0 }}>{blocked}</p>}
        {!blocked && !L.published && dirty && <p className="cnote" style={{ margin: 0 }}>Publishing saves your changes first.</p>}
      </form>

      <p className="cnote" style={{ margin: 0 }}>Licensr displays this price without collecting payment. You can update the listing after publishing or use “listing price 10”, “publish”, and “unpublish” in chat.</p>
    </>
  );
}
