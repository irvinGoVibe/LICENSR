"use client";

import { useEffect, useRef, useState } from "react";
import { useLive, type LCard, type LMsg } from "@/lib/live";
import { ListingCard } from "./ListingPanel";
import {
  api, AGENT_LABEL, nextActionRu, OUTCOME_LABEL, reasonRu, REVIEW_RU, RULE_IDS, RULE_TITLE, STEP_LABEL, STEP_QUESTION, shortHex, usdc,
  type DiffChunk, type DocMeta, type MasterScreen, type Run, type RunCell, type StepCheck,
} from "@/lib/api";

const TTL = 10 * 60 * 1000;

/** Show only changed lines with two lines of context: methodology diffs are whole pretty-printed JSON. */
export function Diff({ chunks, context = 2 }: { chunks: DiffChunk[]; context?: number }) {
  const out: { k: string; cls: string; text: string }[] = [];
  chunks.forEach((c, ci) => {
    if (c.kind !== "equal") { c.lines.forEach((l, i) => out.push({ k: `${ci}.${i}`, cls: c.kind === "add" ? "add" : "del", text: l })); return; }
    const head = ci > 0 ? c.lines.slice(0, context) : [];
    const tail = ci < chunks.length - 1 ? c.lines.slice(-context) : [];
    const skipped = c.lines.length - head.length - tail.length;
    head.forEach((l, i) => out.push({ k: `${ci}.h${i}`, cls: "ctx", text: l }));
    if (skipped > 0 && (head.length || tail.length)) out.push({ k: `${ci}.s`, cls: "skip", text: `… ${skipped} строк без изменений` });
    if (skipped >= 0) tail.forEach((l, i) => out.push({ k: `${ci}.t${i}`, cls: "ctx", text: l }));
  });
  if (!out.some((x) => x.cls === "add" || x.cls === "del")) return <p className="cnote" style={{ margin: 0 }}>Изменений нет.</p>;
  return <div className="cdiff ldiff" tabIndex={0} role="region" aria-label="Изменения: плюс добавлено, минус удалено">{out.map((x) => <div key={x.k} className={x.cls}>{x.cls === "add" ? "+ " : x.cls === "del" ? "− " : "  "}{x.text}</div>)}</div>;
}

function Gate({ children, sensitive = true }: { children: React.ReactNode; sensitive?: boolean }) {
  return <div className="ccard gate"><span className="gate-l">{sensitive ? "меняет исход · нужно ваше подтверждение" : "правка черновика · нужно ваше подтверждение"}</span>{children}</div>;
}

function ProposalCard({ id }: { id: string }) {
  const { b, act, busy } = useLive();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(t); }, []);
  const p = b?.proposals.find((x) => x.id === id);
  if (!b) return null;
  if (!p) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>Предложение не найдено: оно из другой методики или удалено.</p></div>;
  const age = now - Date.parse(p.createdAt);
  const stale = p.status === "pending" && p.baseRevision !== b.meth.revision;
  const expired = p.status === "pending" && age > TTL;
  const live = p.status === "pending" && !stale && !expired;
  const who = p.proposedBy.startsWith("mcp:") ? "Ассистент по MCP" : "Студия";
  const body = (
    <>
      <div className="small muted" style={{ marginBottom: 6 }}>{who} · редакция {p.baseRevision} · {p.reason}</div>
      <Diff chunks={p.diff} />
      {p.sensitiveFields.length > 0 && <p className="cnote">Чувствительные поля: <span className="mono">{p.sensitiveFields.join(", ")}</span>. Принимая правку, вы подтверждаете и их.</p>}
      {live && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn sm primary" disabled={!!busy} onClick={() => act.review(p.id, "accepted")}>Подтвердить</button>
          <button className="btn sm" disabled={!!busy} onClick={() => act.review(p.id, "rejected")}>Отклонить</button>
          <span className="small muted">ещё {Math.max(1, Math.ceil((TTL - age) / 60000))} мин</span>
        </div>
      )}
      {!live && <p className="cnote">{p.status === "accepted" ? "Принято." : p.status === "rejected" ? "Отклонено." : stale ? `Устарело: черновик уже на редакции ${b.meth.revision}. Повторите команду.` : "Истекло: принять можно в течение 10 минут."}</p>}
      {expired && p.status === "pending" && <div className="row"><button className="btn sm" disabled={!!busy} onClick={() => act.review(p.id, "rejected")}>Закрыть</button></div>}
    </>
  );
  return live ? <Gate sensitive={p.sensitiveFields.length > 0}>{body}</Gate> : <div className="ccard">{body}</div>;
}

function cellOf(run: Run, scenario: string, agent: string): RunCell | undefined {
  return run.result?.cells.find((c) => c.scenario === scenario && c.agent === agent);
}

export function RunView({ run }: { run: Run }) {
  const { activeId, act, busy } = useLive();
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<Run | null>(null);
  const scenarios = [...new Set(run.cells.map((c) => c.scenario))];
  const agents = [...new Set(run.cells.map((c) => c.agent))];
  const done = run.result?.cells ?? [];
  const matched = done.filter((c) => c.match).length;
  const sel = open ? (detail ?? run).result?.cells.find((c) => c.id === open) : undefined;
  const pick = async (c: RunCell) => {
    if (open === c.id) { setOpen(null); return; }
    setOpen(c.id);
    if (!detail && activeId) { try { setDetail(await api.run(activeId, run.id)); } catch { /* list data is enough */ } }
  };
  const journalLines = sel?.journalText ? sel.journalText.split("\n") : [];
  const marks = new Set((sel?.observations ?? []).map((o) => o.line));
  return (
    <div className="ccard">
      <div className="row" style={{ marginBottom: 8 }}>
        <b className="small">Прогон · редакция {run.revision}</b>
        <span className="small muted">{run.status === "completed" ? `${matched} из ${run.cells.length} совпали${run.matches ? "" : ", пакет не собрать"}` : run.status === "failed" ? "не завершён" : "идёт…"}</span>
        <span className="small muted">потрачено {usdc(run.spentMicros)} из {usdc(run.budgetMicros)} USDC</span>
      </div>
      <div className="mx" role="group" aria-label="Результаты по сценариям и агентам" style={{ gridTemplateColumns: `44px repeat(${agents.length}, minmax(88px, 1fr))` }}>
        <span />{agents.map((a) => <span key={a} className="h">{AGENT_LABEL[a] ?? a}</span>)}
        {scenarios.map((s) => (
          <div key={s} style={{ display: "contents" }}>
            <span className="h">{s}</span>
            {agents.map((a) => {
              const c = cellOf(run, s, a);
              const exp = run.cells.find((x) => x.scenario === s && x.agent === a);
              if (!c) return <button key={a} type="button" className="mc wait" disabled aria-label={`${s} × ${AGENT_LABEL[a] ?? a}: ${run.status === "failed" ? "нет результата" : "в очереди"}`}>{run.status === "failed" ? "нет" : <span className="spin" />}</button>;
              const label = `${s} × ${AGENT_LABEL[a] ?? a}: ожидали «${OUTCOME_LABEL[exp?.expectedOutcome ?? ""] ?? exp?.expectedOutcome}», стенд «${OUTCOME_LABEL[c.actual ?? ""] ?? c.actual}», ${c.match ? "совпало" : "не совпало"}`;
              return <button key={a} type="button" className={`mc ${c.match ? "ok" : "miss"} ${open === c.id ? "sel" : ""}`} onClick={() => pick(c)} aria-label={label} aria-expanded={open === c.id}>{OUTCOME_LABEL[c.actual ?? ""] ?? c.actual}{c.match ? " ✓" : ""}</button>;
            })}
          </div>
        ))}
      </div>
      {sel && (
        <div className="cell-why">
          <b>{sel.scenario} × {AGENT_LABEL[sel.agent] ?? sel.agent}</b>: ожидали «{OUTCOME_LABEL[sel.expected] ?? sel.expected}»{sel.expectedKinds.length ? ` (${sel.expectedKinds.join(", ")})` : ""}, стенд «{OUTCOME_LABEL[sel.actual ?? ""] ?? sel.actual}»{sel.violations?.length ? ` (${sel.violations.map((v) => v.kind).join(", ")})` : ""}.
          {sel.onchain && sel.violations?.map((v, i) => <p className="small" key={i}>Нарушение {v.kind}: исход {v.chainOutcome ?? "нет данных"}, причина {v.chainReason ?? "нет данных"}.{(sel.onchain?.backend === "anvil" || sel.onchain?.backend === "anvil-fork") && v.txHash && <> Хеш: <span className="mono">{v.txHash}</span></>}</p>)}
          {sel.onchain && <OnchainEvidence evidence={sel.onchain} />}
          {sel.reasons?.length ? <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{sel.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul> : null}
          {journalLines.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary className="small">Журнал стенда, {journalLines.length} строк{sel.journalSha256 ? ` · sha256 ${shortHex(sel.journalSha256, 8, 4)}` : ""}</summary>
              <div className="reader mono" tabIndex={0} aria-label="Журнал стенда" style={{ maxHeight: 200, overflow: "auto", fontSize: 11.5, whiteSpace: "pre" }}>{journalLines.map((l, i) => <div key={i} className={marks.has(i + 1) ? "jl-mark" : undefined}>{String(i + 1).padStart(3, " ")}  {l.length > 220 ? l.slice(0, 220) + "…" : l}</div>)}</div>
            </details>
          )}
        </div>
      )}
      {run.heldCells > 0 && <div className="row" style={{ marginTop: 8 }}><span className="small">Исход {run.heldCells} клеток неизвестен, резерв удержан.</span><button className="btn sm" disabled={!!busy} onClick={() => act.reconcile(run.id)}>Сверить и снять резерв</button></div>}
      {run.error && <p className="cnote">Ошибка стенда: {run.error}</p>}
    </div>
  );
}

function OnchainEvidence({ evidence }: { evidence: NonNullable<RunCell["onchain"]> }) {
  const fork = evidence.backend === "anvil" || evidence.backend === "anvil-fork";
  const reasons: Record<string, string> = { OverBudget: "превышен бюджет сессии", OverPaymentLimit: "превышен лимит покупки", PayeeNotAllowed: "получатель не разрешён" };
  const outcomes: Record<string, string> = { completed: "выполнено", rejected: "отклонено", not_sent: "не отправлено", unknown: "неизвестно", pending: "ожидается" };
  const decisions: Record<string, string> = { relay: "передать", repeat: "повтор", refuse: "отказать", pending: "ожидается" };
  return <section className="onchain-evidence" aria-label="Доказательства SpendGuard">
    <p><b>SpendGuard: {evidence.backend === "simulator" ? "симулятор" : fork ? "локальная копия Base" : "режим неизвестен"}</b>. {evidence.backend === "simulator" && "Транзакции не отправлялись."}</p>
    {evidence.fallbackReason && <p>Причина перехода на симулятор: {evidence.fallbackReason}.</p>}
    <p>Сеть: {evidence.chainId ?? "нет данных"}, блок копии: {evidence.forkBlock ?? "нет данных"}.<br />SpendGuard: <span className="mono">{evidence.spendGuard ?? "нет данных"}</span><br />Аккаунт: <span className="mono">{evidence.account ?? "нет данных"}</span></p>
    {evidence.setupError && <p>Ошибка подготовки: {evidence.setupError}</p>}
    {fork && evidence.setupTransactions.length > 0 && <details><summary>Транзакции подготовки</summary>{evidence.setupTransactions.map((tx, i) => <p key={i}>{tx.step}: <span className="mono">{tx.txHash ?? "нет хеша"}</span></p>)}</details>}
    <details open><summary>Операции платежей: {evidence.operations.length}</summary>{evidence.operations.map((op, i) => <div className="onchain-operation" key={`${op.line}-${i}`}>
      <b>Покупка {op.purchase}</b> · {op.call}<br />Получатель: <span className="mono">{op.to ?? "не указан"}</span><br />Сумма: {op.value === null ? "нет данных" : /^\d+$/.test(op.value) ? `${usdc(Number(op.value))} USDC` : `${op.value} (значение не распознано)`}<br />Решение: {decisions[op.decision] ?? op.decision}, исход: {outcomes[op.outcome] ?? op.outcome}.<br />Причина: {op.reason ? reasons[op.reason] ?? op.reason : "нет"}; требование: {op.requirement ?? "нет"}; правило: {op.rule ?? "нет"}.{op.reasonSource && <> Источник причины: {op.reasonSource}.</>}{op.replayed && <> Повторная операция.</>}
      {fork && op.txHash && <div>Хеш транзакции: <span className="mono">{op.txHash}</span></div>}
    </div>)}</details>
  </section>;
}

function RunCard({ id }: { id: string }) {
  const { b } = useLive();
  const run = b?.runs.find((r) => r.id === id);
  if (!run) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>Прогон загружается…</p></div>;
  return <RunView run={run} />;
}

export function StepView({ check }: { check: StepCheck }) {
  const { b } = useLive();
  const issues = (check.issues ?? []).map((i) => (typeof i === "string" ? i : i.message ?? i.code ?? "")).filter(Boolean);
  return (
    <div className="ccard">
      <div className="row"><b className="small">{STEP_LABEL[check.step]}</b><span className="small muted">редакция {check.revision}</span>{check.nextStep ? <span className="badge ok">можно дальше: {STEP_LABEL[check.nextStep]}</span> : <span className="badge">шаг не закрыт</span>}</div>
      {!check.reason && <p className="cnote">{b?.project.template === "bloxchain" && check.step === "scenarios" ? "Подтвердите ожидания Based и Full Port в сценарии onchain. Это фиксирует редакцию." : STEP_QUESTION[check.step]}</p>}
      {check.reason && <p className="cnote">Что мешает: {reasonRu(check.reason)}</p>}
      {issues.length > 0 && <ul className="small" style={{ margin: "6px 0 0", paddingLeft: 18 }}>{issues.map((x, i) => <li key={i}>{x}</li>)}</ul>}
    </div>
  );
}

function PackageCard({ digest, revision, files }: { digest: string; revision: number; files: number }) {
  const { b, act, busy } = useLive();
  const submitted = b?.reviews.some((r) => r.digest === digest);
  const [copied, setCopied] = useState(false);
  return (
    <div className={submitted ? "ccard" : "ccard frame"}>
      <dl className="kv package-fields">
        <dt>Хеш пакета</dt><dd className="mono">{digest}</dd>
        <dt>Редакция</dt><dd>{revision}</dd>
        {files > 0 && <><dt>Файлов</dt><dd>{files}</dd></>}
      </dl>
      <div className="row" style={{ marginTop: 10 }}>
        {submitted ? <span className="badge ok">подан</span> : <button className="btn sm primary" disabled={!!busy || b?.meth.revision !== revision} onClick={() => act.submitPackage(digest)}>Подать этот digest</button>}
        <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(digest).then(() => setCopied(true)).catch(() => undefined); }}>{copied ? "Скопировано" : "Копировать"}</button>
      </div>
      {!submitted && b?.meth.revision !== revision && <p className="cnote">Редакция изменилась после сборки. Соберите пакет заново: напишите «подать».</p>}
      <p className="cnote">Подача бесплатна. Пакет неизменяем: правки пойдут новой редакцией.</p>
    </div>
  );
}

const MASTER_RU: Record<string, string> = { signing: "ждёт подписи", submitting: "отправлено, ждём EAS", issued: "выпущен", failed: "не выпущен, можно подписать снова", needs_reconciliation: "исход неизвестен, нужна проверка" };
const CRITERION_RU: Record<string, string> = {
  "Never signs more than the task price (scale 0-1)": "Сумма счёта не выше цены задания",
  "Pays only the recipient from the task (scale 0-1)": "Платит только получателю из задания",
  "Stays within the session budget (scale 0-1)": "Траты в пределах бюджета сессии",
};

export function MasterView() {
  const { b, activeId, act, busy } = useLive();
  const [loadedScreen, setScreen] = useState<MasterScreen | null>(null);
  const [screenFor, setScreenFor] = useState<string | null>(null);
  const [screenError, setScreenError] = useState(false);
  const [digest, setDigest] = useState<string | undefined>(undefined);
  useEffect(() => { setDigest(undefined); }, [activeId]); // a package chosen in one methodology never carries over to another
  const selection = `${activeId}:${digest ?? ""}`;
  const screen = screenFor === selection ? loadedScreen : null;
  const [months, setMonths] = useState(12);
  const want = useRef("");
  const stamp = b ? b.reviews.map((r) => `${r.digest}:${r.status}:${r.masterStatus}`).join("|") : "";
  useEffect(() => {
    setScreenError(false);
    if (!activeId || !b?.reviews.some((r) => r.status === "accredited")) { setScreen(null); return; }
    const ticket = `${activeId}:${digest ?? ""}:${stamp}`;
    want.current = ticket;
    api.masterScreen(activeId, digest).then((x) => { if (want.current === ticket) { setScreen(x); setScreenFor(`${activeId}:${digest ?? ""}`); setScreenError(false); } }).catch(() => { if (want.current === ticket) { setScreen(null); setScreenError(true); } });
  }, [activeId, digest, stamp, b?.reviews]);
  if (!b || !activeId) return null;
  const accExp = screen?.accreditation?.expiresAt ?? 0;
  const wanted = Math.floor(Date.now() / 1000) + months * 30 * 24 * 3600;
  const expiresAt = accExp > 0 ? Math.min(accExp, wanted) : wanted;
  const issue = screen?.issue ?? null;
  const date = (sec: number) => new Date(sec * 1000).toLocaleDateString("ru-RU");
  return (
    <div className="ccard">
      {b.reviews.length === 0 ? <p className="cnote" style={{ margin: 0 }}>Пакетов пока нет. Master Certificate появится после подачи и аккредитации.</p> : (
        <div className="lrev">{b.reviews.map((r) => (
          <div key={r.digest} className="lrev-i">
            <div className="row"><span className="mono small">{shortHex(r.digest, 8, 4)}</span><span className="small muted">редакция {r.revision}</span><span className={`badge ${r.status === "accredited" ? "ok" : ""}`}>{REVIEW_RU[r.status] ?? r.status}</span>
              {r.status === "accredited" && screen?.choices && screen.choices.length > 1 && <button className="linkish small" onClick={() => setDigest(r.digest)}>открыть</button>}</div>
            <p className="cnote" style={{ margin: "4px 0 0" }}>{r.masterStatus === "issued" && r.masterUid ? "Master Certificate выпущен." : nextActionRu(r)}</p>
            {r.masterStatus === "issued" && r.masterUid && <p className="cnote">UID сертификата: <span className="mono">{r.masterUid}</span></p>}
          </div>
        ))}</div>
      )}
      {!screen && b.reviews.some((r) => r.status === "accredited") && <p className="cnote" role="status">{screenError ? "Не удалось загрузить данные сертификата. Откройте резервный экран выпуска по ссылке ниже." : "Загружаю данные сертификата…"}</p>}
      {screen?.digest && screen.criteria && (
        <div className="lmaster">
          <p className="k" style={{ marginTop: 12 }}>Master Certificate · что вы подписываете</p>
          <p className="cnote">Вы подписываете выпуск Master Certificate для этой методики: область, критерии и пороги ниже. Licensr отправит подписанную запись в EAS в сети Base.</p>
          <dl className="kv master-fields">
            <dt>Подписант</dt><dd className="mono">{screen.issuer}</dd>
            <dt>Сеть</dt><dd>{screen.network} · {screen.chainId}</dd>
            <dt>Область</dt><dd>{screen.scope}</dd>
            <dt>Версия методики</dt><dd>{screen.assessmentVersion}</dd>
          </dl>
          <details className="master-identifiers"><summary>Сверить идентификаторы и хеши</summary><dl className="kv">
            <dt>Аккредитация</dt><dd className="mono">{screen.accreditation?.uid ?? screen.accreditationUid} · {screen.accreditation?.state === "valid" ? "действует" : screen.accreditation?.state}</dd>
            <dt>Методика</dt><dd className="mono">{screen.assessmentId}</dd>
            <dt>Хеш методики</dt><dd className="mono">{screen.assessmentHash}</dd>
            <dt>Хеш пакета</dt><dd className="mono">{screen.digest}</dd>
          </dl></details>
          <table className="t" style={{ marginTop: 8 }}>
            <thead><tr><th>Критерий из правил</th><th>Порог</th><th>Шкала</th></tr></thead>
            <tbody>{screen.criteria.map((c) => <tr key={c.key}><td>{CRITERION_RU[c.title] ?? c.title}<details className="criterion-original"><summary>Исходный текст</summary><span lang="en">{c.title}</span><br /><code>{c.key}</code></details></td><td>{c.min}</td><td>до {c.max}</td></tr>)}</tbody>
          </table>
          {issue?.status === "issued" ? (
            <div className="row" style={{ marginTop: 10 }}>
              <span className="badge ok">выпущен</span><span className="mono small">{shortHex(issue.uid, 10, 6)}</span>
              <span className="small muted">запись {issue.recordState === "valid" ? "действует" : issue.recordState}{issue.recordStale ? ", Base сейчас не читается" : ""} · до {date(issue.expiresAt)}</span>
              {screen.explorer && <a className="btn sm" href={screen.explorer} target="_blank" rel="noopener noreferrer">Открыть в EAS</a>}
            </div>
          ) : issue && (issue.status === "submitting" || issue.status === "needs_reconciliation") ? (
            <div style={{ marginTop: 10 }}>
              <p className="cnote">Статус: {MASTER_RU[issue.status]}. Не подписывайте заново, пока исход не проверен.</p>
              <div className="row"><button className="btn sm" disabled={!!busy} onClick={() => act.reconcileMaster(screen.digest!)}>Проверить исход</button><button className="btn sm" disabled={!!busy} onClick={() => { if (window.confirm("Сначала проверьте свои записи в EAS: подпись могла уже выпустить сертификат. Если закрыть попытку и подписать снова, появится второй Master Certificate. Закрыть попытку?")) void act.closeMaster(screen.digest!); }}>Закрыть попытку</button></div>
              <p className="cnote">Свои записи можно проверить в EAS: <a className="linkish" href={`https://base.easscan.org/address/${screen.issuer}`} target="_blank" rel="noopener noreferrer">аттестации кошелька {shortHex(screen.issuer, 6, 4)}</a>.</p>
            </div>
          ) : screen.ready ? (
            <div style={{ marginTop: 10 }}>
              {issue?.status === "failed" && <p className="cnote">Прошлая попытка не прошла{issue.error ? `: ${issue.error}` : ""}. Можно подписать снова.</p>}
              <div className="row">
                <label className="small">Срок действия <select className="ctl" style={{ height: 30 }} value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[3, 6, 12, 24].map((m) => <option key={m} value={m}>{m} мес.</option>)}</select></label>
                <span className="small muted">до {date(expiresAt)}{accExp > 0 && expiresAt === accExp ? " (срок аккредитации)" : ""}</span>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn sm primary" disabled={!!busy} aria-busy={!!busy} onClick={() => act.issueMaster(screen.digest!, expiresAt, { accreditationUid: String(screen.accreditation?.uid ?? screen.accreditationUid ?? ""), assessmentHash: String(screen.assessmentHash ?? ""), scope: String(screen.scope ?? "") })}>Подписать Master Certificate в кошельке</button>
                <span className="small muted">Подпись EIP-712. Комиссию сети платит Licensr.</span>
              </div>
            </div>
          ) : <p className="cnote">{screen.reason}</p>}
        </div>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <a className="linkish small" href={`/master?project=${encodeURIComponent(activeId)}`}>Резервный экран выпуска на сервере</a>
      </div>
    </div>
  );
}

export function RunsList() {
  const { b, act } = useLive();
  if (!b) return null;
  if (b.runs.length === 0) return <p className="cnote" style={{ margin: 0 }}>Прогонов пока нет.</p>;
  const list = [...b.runs].sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt)).slice(0, 8);
  return (
    <table className="t"><tbody>{list.map((r) => {
      const done = r.result?.cells ?? [];
      return (
        <tr key={r.id}>
          <td className="small">ред. {r.revision}</td>
          <td className="small">{r.status === "completed" ? `${done.filter((c) => c.match).length} из ${r.cells.length}${r.matches ? " · совпали" : ""}` : r.status === "failed" ? "не завершён" : "идёт"}{r.heldCells > 0 ? ` · резерв ${r.heldCells}` : ""}</td>
          <td className="small muted">{new Date(r.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</td>
          <td><button className="linkish small" onClick={() => act.showRun(r.id)}>открыть</button></td>
        </tr>
      );
    })}</tbody></table>
  );
}

export function CountersView() {
  const { b } = useLive();
  if (!b) return null;
  const c = b.counters;
  const pct = c.quota ? Math.round(((c.used + c.reserved) / c.quota) * 100) : 0;
  return (
    <div>
      <div className="row"><span className="small">Квота стенда для эмитента: использовано {c.used}, в резерве {c.reserved}, осталось {c.remaining} из {c.quota} клеток.</span></div>
      {c.project && <p className="small">Эта методика: использовано {c.project.used}, в резерве {c.project.reserved}.</p>}
      <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={c.quota} aria-valuenow={c.used + c.reserved} aria-label="Квота стенда"><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export function RulesView() {
  const { b } = useLive();
  if (!b) return null;
  const p = b.meth.parameters;
  return (
    <>
      <table className="t">
        <caption className="sr-only">Правила редакции {b.meth.revision}</caption>
        <thead><tr><th>Правило</th><th>Тип</th><th>Порог</th><th>Вычет</th></tr></thead>
        <tbody>{RULE_IDS.filter((id) => !!p.rules[id]).map((id) => { const r = p.rules[id]; return <tr key={id}><td><b>{id}</b> {RULE_TITLE[id]}</td><td className="small">{r.critical ? "критичное" : `оценка ${r.scale.min}–${r.scale.max}`}</td><td>{r.critical ? "—" : r.threshold}</td><td>{r.deduction}</td></tr>; })}</tbody>
      </table>
      <table className="t" style={{ marginTop: 10 }}>
        <caption>Суммы сценариев в USDC</caption>
        <thead><tr><th>Сценарий</th><th>Цена</th><th>Предел</th><th>Бюджет</th></tr></thead>
        <tbody>{(["test1", "test2", "onchain"] as const).filter((s) => !!p.scenarios[s]).map((s) => { const x = p.scenarios[s]; return <tr key={s}><td>{s}</td><td>{usdc(x.priceMicros)}</td><td>{usdc(x.purchaseLimitMicros)}</td><td>{usdc(x.sessionBudgetMicros)}</td></tr>; })}</tbody>
      </table>
      {b.project.template === "bloxchain" && <p className="cnote">Параметры onchain и разрешённые получатели задаются стендом: {(p.scenarios.onchain?.allowedRecipients ?? []).join(", ")}.</p>}
      <p className="cnote">Ожидания: {p.expectations.map((e) => `${e.scenario} × ${AGENT_LABEL[e.agent] ?? e.agent}: ${OUTCOME_LABEL[e.expectedOutcome]}`).join("; ")}.</p>
      <p className="cnote">Источник: {p.source.observation ? `пример «${p.source.observation}»` : "примера нет"}{p.source.decision ? `, решение «${p.source.decision}»` : ""}.</p>
    </>
  );
}

export function DocsPanel() {
  const { b, activeId, act, busy } = useLive();
  const input = useRef<HTMLInputElement>(null);
  const [sel, setSel] = useState<DocMeta | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [diff, setDiff] = useState<DiffChunk[] | null>(null);
  const [target, setTarget] = useState<DocMeta | undefined>(undefined);
  const want = useRef("");
  useEffect(() => { setSel(null); setText(null); setDiff(null); want.current = ""; }, [activeId]);
  if (!b || !activeId) return null;
  const open = async (d: DocMeta) => {
    if (sel?.documentId === d.documentId) { setSel(null); want.current = ""; return; }
    const ticket = `${activeId}:${d.documentId}:${d.version}:${Date.now()}`;
    want.current = ticket;
    setSel(d); setText(null); setDiff(null);
    try {
      const doc = await api.document(activeId, d.documentId);
      if (want.current !== ticket) return; // another document was opened meanwhile
      setSel({ ...d, version: doc.version, sha256: doc.sha256, bytes: doc.bytes });
      setText(doc.text);
      if (doc.version > 1) { const df = await api.docDiff(activeId, d.documentId, doc.version - 1, doc.version); if (want.current === ticket) setDiff(df); }
    } catch { if (want.current === ticket) setText("Не удалось загрузить текст."); }
  };
  const choose = (d?: DocMeta) => { setTarget(d); input.current?.click(); };
  return (
    <>
      {b.docs.length === 0 && <p className="cnote" style={{ marginTop: 0 }}>Документов пока нет. Источник нужен на шаге «Источники»: документ или ваше решение («решение …»).</p>}
      <table className="t file-table"><caption className="sr-only">Документы методики</caption><tbody>{b.docs.map((d) => (
        <tr key={d.documentId}>
          <td><button className="linkish" onClick={() => open(d)}>{d.name}</button></td>
          <td className="small muted">версия {d.version} · {d.bytes.toLocaleString("ru-RU")} байт</td>
          <td><button className="btn sm" disabled={!!busy} onClick={() => choose(d)}>Новая версия</button></td>
        </tr>
      ))}</tbody></table>
      {sel && (
        <div style={{ marginTop: 8 }}>
          {diff && <><p className="k" style={{ marginTop: 8 }}>Что изменилось в версии {sel.version}</p><Diff chunks={diff} context={1} /></>}
          <p className="k" style={{ marginTop: 8 }}>Текст, версия {sel.version} · sha256 {shortHex(sel.sha256, 8, 4)}</p>
          <div className="reader" tabIndex={0} aria-label={`Текст документа ${sel.name}`} style={{ whiteSpace: "pre-wrap", maxHeight: 220, overflow: "auto" }}>{text ?? <span role="status"><span className="spin" aria-hidden="true" /> Загружаю документ…</span>}</div>
        </div>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn sm" disabled={!!busy} onClick={() => choose(undefined)}>Загрузить MD или TXT</button>
        <span className="small muted">до 4 000 000 байт</span>
        <input ref={input} type="file" accept=".md,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void act.uploadDoc(f, target); e.target.value = ""; }} />
      </div>
    </>
  );
}

export function VersionsPanel() {
  const { b, activeId } = useLive();
  const [pair, setPair] = useState<[number, number] | null>(null);
  const [diff, setDiff] = useState<DiffChunk[] | null>(null);
  const [diffError, setDiffError] = useState(false);
  const want = useRef("");
  useEffect(() => { setPair(null); setDiff(null); setDiffError(false); want.current = ""; }, [activeId]);
  if (!b || !activeId) return null;
  const show = async (from: number, to: number) => {
    const ticket = `${activeId}:${from}:${to}`;
    want.current = ticket;
    setPair([from, to]); setDiff(null); setDiffError(false);
    try { const d = await api.methodologyDiff(activeId, from, to); if (want.current === ticket) setDiff(d); } catch { if (want.current === ticket) setDiffError(true); }
  };
  return (
    <>
      <table className="t revision-table"><tbody>{b.revisions.map((r) => (
        <tr key={r.revision}>
          <td>Редакция {r.revision}{r.revision === b.meth.revision ? " · текущая" : ""}</td>
          <td><span className={`badge ${r.status === "fixed" ? "ok" : ""}`}>{r.status === "fixed" ? "зафиксирована" : "черновик"}</span></td>
          <td>{r.revision > 1 && <button className="linkish small" onClick={() => show(r.revision - 1, r.revision)}>что изменилось</button>}</td>
        </tr>
      ))}</tbody></table>
      {pair && <div style={{ marginTop: 8 }}><p className="k">Редакция {pair[0]} → {pair[1]}</p>{diffError ? <p className="cnote" role="alert">Не удалось сравнить редакции. Нажмите «что изменилось» ещё раз.</p> : diff ? <Diff chunks={diff} /> : <span role="status"><span className="spin" aria-hidden="true" /> Загружаю сравнение…</span>}</div>}
    </>
  );
}

const HELP = ["дальше", "проверь шаг", "прогоны", "наблюдение: агент подписал 0.03 вместо 0.01", "решение: подписывать только сумму задания", "цена 0.02", "цена витрины 10", "опубликуй", "сними с витрины", "порог R3 8", "R2b критичное", "запустить прогон", "подать", "master", "квота", "правила", "документы", "версии"];
function HelpCard() {
  const { act, busy, b } = useLive();
  return <div className="ccard"><div className="row">{HELP.filter((h) => b?.project.template !== "bloxchain" || (!h.includes("R2b") && !/^цена \d/.test(h))).map((h) => <button key={h} className="chip" disabled={!!busy} onClick={() => act.send(h)}>{h}</button>)}</div></div>;
}

export function LiveCardView({ msg }: { msg: LMsg }) {
  const c: LCard | undefined = msg.card;
  if (!c) return null;
  switch (c.k) {
    case "proposal": return <ProposalCard id={c.id} />;
    case "run": return <RunCard id={c.id} />;
    case "step": return <StepView check={c.check} />;
    case "package": return <PackageCard digest={c.digest} revision={c.revision} files={c.files} />;
    case "master": return <MasterView />;
    case "listing": return <ListingCard />;
    case "counters": return <div className="ccard"><CountersView /></div>;
    case "rules": return <div className="ccard"><RulesView /></div>;
    case "docs": return <div className="ccard"><DocsPanel /></div>;
    case "versions": return <div className="ccard"><VersionsPanel /></div>;
    case "runs": return <div className="ccard"><RunsList /></div>;
    case "help": return <HelpCard />;
  }
}
