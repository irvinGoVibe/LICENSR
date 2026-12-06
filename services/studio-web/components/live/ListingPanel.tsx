"use client";

import { useEffect, useRef, useState } from "react";
import { useLive } from "@/lib/live";
import { formatUsdc, LISTING_MAX_MICROS, LISTING_SUMMARY_MAX, parseUsdcMicros, STEP_LABEL, usdcAmount, type Listing } from "@/lib/api";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "");
/** Only http(s) links from the server become clickable. */
const safeUrl = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);
const PRICE_ERR = "Цена от 0.01 до 1000 USDC, не больше двух знаков после запятой.";
const STATUS_RU: Record<NonNullable<Listing["status"]>, string> = { in_review: "на аккредитации", accredited: "аккредитована" };

/** Published state, date, accreditation status and the public link. */
function ListingState({ L }: { L: Listing }) {
  const url = safeUrl(L.publicUrl);
  return (
    <>
      <div className="row">
        <span className={`badge ${L.published ? "ok" : ""}`}>{L.published ? "на витрине" : "не опубликована"}</span>
        {L.published && L.publishedAt && <span className="small muted">с {when(L.publishedAt)}</span>}
        {L.status && <span className={`badge ${L.status === "accredited" ? "ok" : ""}`}>{STATUS_RU[L.status]}</span>}
      </div>
      {L.priceMicros != null && <p className="lprice"><b>{formatUsdc(L.priceMicros)}</b> <span className="small muted">за аттестацию агента</span></p>}
      {L.summary && <p className="small lsummary">{L.summary}</p>}
      {L.published && url && <a className="linkish small" href={url} target="_blank" rel="noopener noreferrer">Открыть на сайте ↗</a>}
    </>
  );
}

/** Chat card: the current listing, read from the open project. */
export function ListingCard() {
  const { b } = useLive();
  if (!b) return null;
  if (!b.listing) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>Витрина сейчас недоступна: сервер не ответил.</p></div>;
  return <div className="ccard llisting"><ListingState L={b.listing} /><p className="cnote">Цена и описание: вкладка «Витрина» справа.</p></div>;
}

/** Right panel tab «Витрина»: price in USDC, short summary, publish or unpublish on the Licensr site. */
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
      <p className="cnote" style={{ margin: 0 }} role="status">Витрина сейчас недоступна: сервер не ответил.</p>
      <div className="row" style={{ marginTop: 8 }}><button className="btn sm" disabled={!!busy} onClick={() => act.refresh()}>Повторить</button></div>
    </div>
  );

  const micros = price.trim() ? parseUsdcMicros(price) : null;
  const priceErr = !price.trim() ? "Укажите цену."
    : micros === null || micros < 10_000 || micros > LISTING_MAX_MICROS ? PRICE_ERR
    : null;
  const text = summary.trim();
  const sumErr = !text ? "Напишите короткое описание." : text.length > LISTING_SUMMARY_MAX ? `Не длиннее ${LISTING_SUMMARY_MAX} символов.` : null;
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

  const blocked = !L.published && (!submitted ? `Опубликовать можно после подачи пакета в Licensr. Сейчас шаг «${STEP_LABEL[b.step.step]}».`
    : dirty ? (valid ? null : "Исправьте цену и описание.")
    : !hasSaved ? "Сначала укажите цену и описание." : null);

  return (
    <>
      <div className={`next ${L.published ? "" : submitted ? "on" : ""}`}>
        <b>Витрина на сайте Licensr</b>
        <p className="small muted" style={{ margin: "4px 0 10px" }}>Карточка методики в каталоге сайта: агенты видят описание, правила и цену аттестации.</p>
        <ListingState L={L} />
      </div>

      <form className="lform llisting-form" style={{ marginTop: 0 }} onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        <label className="lfield">
          <span>Цена аттестации, USDC</span>
          <span className="lprice-in">
            <input className="ctl mono" inputMode="decimal" autoComplete="off" placeholder="10.00" value={price} aria-invalid={dirty && !!priceErr} aria-describedby="listing-price-hint"
              onChange={(e) => edit(() => setPrice(e.target.value))} />
            <span className="small muted">USDC</span>
          </span>
          <span id="listing-price-hint" className={`small ${dirty && priceErr ? "lerr" : "muted"}`}>{dirty && priceErr ? priceErr : micros !== null && !priceErr ? `${formatUsdc(micros)} за аттестацию агента` : "за аттестацию агента, от 0.01 до 1000"}</span>
        </label>
        <label className="lfield">
          <span>Короткое описание</span>
          <textarea className="ctl" rows={4} maxLength={LISTING_SUMMARY_MAX} value={summary} placeholder="Что проверяет методика и каким агентам она нужна." aria-invalid={dirty && !!sumErr} aria-describedby="listing-summary-hint"
            onChange={(e) => edit(() => setSummary(e.target.value))} />
          <span id="listing-summary-hint" className="lcount small"><span className={dirty && sumErr ? "lerr" : "muted"}>{dirty && sumErr ? sumErr : "Видно в каталоге под названием."}</span><span className={summary.length > LISTING_SUMMARY_MAX - 20 ? "" : "muted"} aria-label={`${summary.length} из ${LISTING_SUMMARY_MAX} символов`}>{summary.length} / {LISTING_SUMMARY_MAX}</span></span>
        </label>

        {failed && lastError && <p className="s-warn" role="alert">{lastError}</p>}
        {saved && !dirty && <p className="cnote" role="status" style={{ margin: 0 }}>{L.published ? "Сохранено. Сайт показывает новые данные." : "Сохранено."}</p>}

        <div className="row">
          <button type="submit" className="btn sm" disabled={!dirty || !valid || !!busy}>Сохранить</button>
          {L.published
            ? <button type="button" className="btn sm" disabled={!!busy} onClick={() => void unpublish()}>Снять с витрины</button>
            : <button type="button" className="btn sm primary" disabled={!!blocked || !!busy} aria-describedby={blocked ? "listing-blocked" : undefined} onClick={() => void publish()}>Опубликовать на сайте</button>}
        </div>
        {blocked && <p id="listing-blocked" className="cnote" style={{ margin: 0 }}>{blocked}</p>}
        {!blocked && !L.published && dirty && <p className="cnote" style={{ margin: 0 }}>Перед публикацией сохраню правки.</p>}
      </form>

      <p className="cnote" style={{ margin: 0 }}>Цена пока только показывается на витрине: оплаты через Licensr нет. Изменить цену и описание можно и после публикации. В чате: «цена витрины 10», «опубликуй», «сними с витрины».</p>
    </>
  );
}
