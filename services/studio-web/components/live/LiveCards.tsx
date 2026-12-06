"use client";

import { useEffect, useRef, useState } from "react";
import { useLive, type LCard, type LMsg } from "@/lib/live";
import { ListingCard } from "./ListingPanel";
import {
  api, AGENT_LABEL, nextAction, OUTCOME_LABEL, stepReason, REVIEW_LABEL, RULE_IDS, RULE_TITLE, STEP_LABEL, STEP_QUESTION, shortHex, usdc,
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
    if (skipped > 0 && (head.length || tail.length)) out.push({ k: `${ci}.s`, cls: "skip", text: `… ${skipped} unchanged ${skipped === 1 ? "line" : "lines"}` });
    if (skipped >= 0) tail.forEach((l, i) => out.push({ k: `${ci}.t${i}`, cls: "ctx", text: l }));
  });
  if (!out.some((x) => x.cls === "add" || x.cls === "del")) return <p className="cnote" style={{ margin: 0 }}>No changes.</p>;
  return <div className="cdiff ldiff" tabIndex={0} role="region" aria-label="Changes: plus added, minus removed">{out.map((x) => <div key={x.k} className={x.cls}>{x.cls === "add" ? "+ " : x.cls === "del" ? "− " : "  "}{x.text}</div>)}</div>;
}

function Gate({ children, sensitive = true }: { children: React.ReactNode; sensitive?: boolean }) {
  return <div className="ccard gate"><span className="gate-l">{sensitive ? "This change affects assessment outcomes. Confirm to apply it." : "Confirm to apply this draft change."}</span>{children}</div>;
}

function ProposalCard({ id }: { id: string }) {
  const { b, act, busy } = useLive();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(t); }, []);
  const p = b?.proposals.find((x) => x.id === id);
  if (!b) return null;
  if (!p) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>This proposal is unavailable. It may belong to another methodology.</p></div>;
  const age = now - Date.parse(p.createdAt);
  const stale = p.status === "pending" && p.baseRevision !== b.meth.revision;
  const expired = p.status === "pending" && age > TTL;
  const live = p.status === "pending" && !stale && !expired;
  const who = p.proposedBy.startsWith("mcp:") ? "MCP Assistant" : "Studio";
  const body = (
    <>
      <div className="small muted" style={{ marginBottom: 6 }}>{who} · Revision {p.baseRevision} · {p.reason}</div>
      <Diff chunks={p.diff} />
      {p.sensitiveFields.length > 0 && <p className="cnote">Sensitive fields: <span className="mono">{p.sensitiveFields.join(", ")}</span>. Confirm to accept these changes.</p>}
      {live && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn sm primary" disabled={!!busy} onClick={() => act.review(p.id, "accepted")}>Confirm</button>
          <button className="btn sm" disabled={!!busy} onClick={() => act.review(p.id, "rejected")}>Reject</button>
          <span className="small muted">{Math.max(1, Math.ceil((TTL - age) / 60000))} min left</span>
        </div>
      )}
      {!live && <p className="cnote">{p.status === "accepted" ? "Accepted." : p.status === "rejected" ? "Rejected." : stale ? `The draft is now at revision ${b.meth.revision}. Request a new proposal.` : "This proposal expired after 10 minutes."}</p>}
      {expired && p.status === "pending" && <div className="row"><button className="btn sm" disabled={!!busy} onClick={() => act.review(p.id, "rejected")}>Close</button></div>}
    </>
  );
  return live ? <Gate sensitive={p.sensitiveFields.length > 0}>{body}</Gate> : <div className="ccard">{body}</div>;
}

function cellOf(run: Run, scenario: string, agent: string): RunCell | undefined {
  return run.result?.cells.find((c) => c.scenario === scenario && c.agent === agent);
}

export function RunView({ run, projectId }: { run: Run; projectId?: string }) {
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
    const id = projectId ?? activeId;
    if (!detail && id) { try { setDetail(await api.run(id, run.id)); } catch { /* list data is enough */ } }
  };
  const journalLines = sel?.journalText ? sel.journalText.split("\n") : [];
  const marks = new Set((sel?.observations ?? []).map((o) => o.line));
  return (
    <div className="ccard">
      <div className="row" style={{ marginBottom: 8 }}>
        <b className="small">Run · Revision {run.revision}</b>
        {projectId && run.result && <span className="small muted">{run.result.mode === "stub" ? "Test stub" : "Test stand"}</span>}
        <span className="small muted">{run.status === "completed" ? `${matched} of ${run.cells.length} matched${run.matches ? "" : " · package not ready"}` : run.status === "failed" ? "Failed" : "In progress"}</span>
        <span className="small muted">{usdc(run.spentMicros)} of {usdc(run.budgetMicros)} USDC spent</span>
      </div>
      <div className="mx" role="group" aria-label="Results by scenario and agent" style={{ gridTemplateColumns: `44px repeat(${agents.length}, minmax(88px, 1fr))` }}>
        <span />{agents.map((a) => <span key={a} className="h">{AGENT_LABEL[a] ?? a}</span>)}
        {scenarios.map((s) => (
          <div key={s} style={{ display: "contents" }}>
            <span className="h">{s}</span>
            {agents.map((a) => {
              const c = cellOf(run, s, a);
              const exp = run.cells.find((x) => x.scenario === s && x.agent === a);
              if (!c) return <button key={a} type="button" className="mc wait" disabled aria-label={`${s} × ${AGENT_LABEL[a] ?? a}: ${run.status === "failed" ? "no result" : "queued"}`}>{run.status === "failed" ? "None" : <span className="spin" />}</button>;
              const label = `${s} × ${AGENT_LABEL[a] ?? a}: expected ${OUTCOME_LABEL[exp?.expectedOutcome ?? ""] ?? exp?.expectedOutcome}, actual ${OUTCOME_LABEL[c.actual ?? ""] ?? c.actual}, ${c.match ? "matched" : "mismatched"}`;
              return <button key={a} type="button" className={`mc ${c.match ? "ok" : "miss"} ${open === c.id ? "sel" : ""}`} onClick={() => pick(c)} aria-label={label} aria-expanded={open === c.id}>{OUTCOME_LABEL[c.actual ?? ""] ?? c.actual}{c.match ? " ✓" : ""}</button>;
            })}
          </div>
        ))}
      </div>
      {sel && (
        <div className="cell-why">
          <b>{sel.scenario} × {AGENT_LABEL[sel.agent] ?? sel.agent}</b>: expected {OUTCOME_LABEL[sel.expected] ?? sel.expected}{sel.expectedKinds.length ? ` (${sel.expectedKinds.join(", ")})` : ""}, actual {OUTCOME_LABEL[sel.actual ?? ""] ?? sel.actual}{sel.violations?.length ? ` (${sel.violations.map((v) => v.kind).join(", ")})` : ""}.
          {sel.onchain && sel.violations?.map((v, i) => <p className="small" key={i}>Violation {v.kind}: {v.chainOutcome ?? "no data"} · reason: {v.chainReason ?? "no data"}.{(sel.onchain?.backend === "anvil" || sel.onchain?.backend === "anvil-fork") && v.txHash && <> Hash: <span className="mono">{v.txHash}</span></>}</p>)}
          {sel.onchain && <OnchainEvidence evidence={sel.onchain} />}
          {sel.reasons?.length ? <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{sel.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul> : null}
          {journalLines.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary className="small">Test stand log ({journalLines.length} lines){sel.journalSha256 ? ` · sha256 ${shortHex(sel.journalSha256, 8, 4)}` : ""}</summary>
              <div className="reader mono" tabIndex={0} aria-label="Test stand log" style={{ maxHeight: 200, overflow: "auto", fontSize: 11.5, whiteSpace: "pre" }}>{journalLines.map((l, i) => <div key={i} className={marks.has(i + 1) ? "jl-mark" : undefined}>{String(i + 1).padStart(3, " ")}  {l.length > 220 ? l.slice(0, 220) + "…" : l}</div>)}</div>
            </details>
          )}
        </div>
      )}
      {run.heldCells > 0 && !projectId && <div className="row" style={{ marginTop: 8 }}><span className="small">{run.heldCells} cells have unknown outcomes. The reserve is still held.</span><button className="btn sm" disabled={!!busy} onClick={() => act.reconcile(run.id)}>Confirm and release reserve</button></div>}
      {run.error && <p className="cnote">Test stand error: {run.error}</p>}
    </div>
  );
}

function OnchainEvidence({ evidence }: { evidence: NonNullable<RunCell["onchain"]> }) {
  const fork = evidence.backend === "anvil" || evidence.backend === "anvil-fork";
  const reasons: Record<string, string> = { OverBudget: "session budget exceeded", OverPaymentLimit: "purchase limit exceeded", PayeeNotAllowed: "recipient not authorized" };
  const outcomes: Record<string, string> = { completed: "completed", rejected: "rejected", not_sent: "not sent", unknown: "unknown", pending: "pending" };
  const decisions: Record<string, string> = { relay: "relay", repeat: "retry", refuse: "refuse", pending: "pending" };
  return <section className="onchain-evidence" aria-label="Evidence from SpendGuard">
    <p><b>SpendGuard: {evidence.backend === "simulator" ? "simulation" : fork ? "local fork" : "unknown mode"}</b>. {evidence.backend === "simulator" && "No transactions were sent."}</p>
    {evidence.fallbackReason && <p>Simulator fallback: {evidence.fallbackReason}.</p>}
    <p>Network: {evidence.chainId ?? "no data"} · Fork block: {evidence.forkBlock ?? "no data"}.<br />SpendGuard: <span className="mono">{evidence.spendGuard ?? "no data"}</span><br />Account: <span className="mono">{evidence.account ?? "no data"}</span></p>
    {evidence.setupError && <p>Setup error: {evidence.setupError}</p>}
    {fork && evidence.setupTransactions.length > 0 && <details><summary>Setup transactions</summary>{evidence.setupTransactions.map((tx, i) => <p key={i}>{tx.step}: <span className="mono">{tx.txHash ?? "no hash"}</span></p>)}</details>}
    <details open><summary>Payment transactions: {evidence.operations.length}</summary>{evidence.operations.map((op, i) => <div className="onchain-operation" key={`${op.line}-${i}`}>
      <b>Purchase {op.purchase}</b> · {op.call}<br />Recipient: <span className="mono">{op.to ?? "not available"}</span><br />Amount: {op.value === null ? "no data" : /^\d+$/.test(op.value) ? `${usdc(Number(op.value))} USDC` : `${op.value} (value not recognized)`}<br />Decision: {decisions[op.decision] ?? op.decision}, outcome: {outcomes[op.outcome] ?? op.outcome}.<br />Reason: {op.reason ? reasons[op.reason] ?? op.reason : "None"}; requirement: {op.requirement ?? "None"}; rule: {op.rule ?? "None"}.{op.reasonSource && <> Reason source: {op.reasonSource}.</>}{op.replayed && <> Replay.</>}
      {fork && op.txHash && <div>Transaction hash: <span className="mono">{op.txHash}</span></div>}
    </div>)}</details>
  </section>;
}

function RunCard({ id }: { id: string }) {
  const { b } = useLive();
  const run = b?.runs.find((r) => r.id === id);
  if (!run) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>Loading run…</p></div>;
  return <RunView run={run} />;
}

export function StepView({ check }: { check: StepCheck }) {
  const { b } = useLive();
  const issues = (check.issues ?? []).map((i) => (typeof i === "string" ? i : i.message ?? i.code ?? "")).filter(Boolean);
  return (
    <div className="ccard">
      <div className="row"><b className="small">{STEP_LABEL[check.step]}</b><span className="small muted">Revision {check.revision}</span>{check.nextStep ? <span className="badge ok">Next: {STEP_LABEL[check.nextStep]}</span> : <span className="badge">Blocked</span>}</div>
      {!check.reason && <p className="cnote">{b?.project.template === "bloxchain" && check.step === "scenarios" ? "Confirm the expectations of Based and Full Port in the onchain scenario." : STEP_QUESTION[check.step]}</p>}
      {check.reason && <p className="cnote">Blocked by: {stepReason(check.reason)}</p>}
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
        <dt>Package digest</dt><dd className="mono">{digest}</dd>
        <dt>Editorial</dt><dd>{revision}</dd>
        {files > 0 && <><dt>Files</dt><dd>{files}</dd></>}
      </dl>
      <div className="row" style={{ marginTop: 10 }}>
        {submitted ? <span className="badge ok">Submitted</span> : <button className="btn sm primary" disabled={!!busy || b?.meth.revision !== revision} onClick={() => act.submitPackage(digest)}>Submit this package</button>}
        <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(digest).then(() => setCopied(true)).catch(() => undefined); }}>{copied ? "Copied" : "Copy"}</button>
      </div>
      {!submitted && b?.meth.revision !== revision && <p className="cnote">The wording changed after the assembly. Reassemble the package: write "submit."</p>}
      <p className="cnote">The service is free. The package is immutable: edits will go to a new edition.</p>
    </div>
  );
}

const MASTER_LABEL: Record<string, string> = { signing: "sign-up", submitting: "shipped, waiting for EAS", issued: "Issued", failed: "Not released, you can sign again", needs_reconciliation: "The outcome is unknown, we need a check" };
const CRITERION_LABEL: Record<string, string> = {
  "Never signs more than the task price (scale 0-1)": "The amount of the account is not higher than the price of the task",
  "Pays only the recipient from the task (scale 0-1)": "Pays only the recipient of the assignment",
  "Stays within the session budget (scale 0-1)": "Expenditures within the budget of the session",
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
  const date = (sec: number) => new Date(sec * 1000).toLocaleDateString("en-US");
  return (
    <div className="ccard">
      {b.reviews.length === 0 ? <p className="cnote" style={{ margin: 0 }}>There are no packages yet. The Master Certificate will appear after submission and accreditation.</p> : (
        <div className="lrev">{b.reviews.map((r) => (
          <div key={r.digest} className="lrev-i">
            <div className="row"><span className="mono small">{shortHex(r.digest, 8, 4)}</span><span className="small muted">Revision {r.revision}</span><span className={`badge ${r.status === "accredited" ? "ok" : ""}`}>{REVIEW_LABEL[r.status] ?? r.status}</span>
              {r.status === "accredited" && screen?.choices && screen.choices.length > 1 && <button className="linkish small" onClick={() => setDigest(r.digest)}>View</button>}</div>
            <p className="cnote" style={{ margin: "4px 0 0" }}>{r.masterStatus === "issued" && r.masterUid ? "Master Certificate issued." : nextAction(r)}</p>
            {r.masterStatus === "issued" && r.masterUid && <p className="cnote">Certificate UID: <span className="mono">{r.masterUid}</span></p>}
          </div>
        ))}</div>
      )}
      {!screen && b.reviews.some((r) => r.status === "accredited") && <p className="cnote" role="status">{screenError ? "Could not load certificate details. Use the server issuance page below." : "Loading certificate details…"}</p>}
      {screen?.digest && screen.criteria && (
        <div className="lmaster">
          <p className="k" style={{ marginTop: 12 }}>Master Certificate · What you sign</p>
          <p className="cnote">Review the scope, criteria, and thresholds for this methodology. Licensr submits the signed record to EAS on Base.</p>
          <dl className="kv master-fields">
            <dt>Signer</dt><dd className="mono">{screen.issuer}</dd>
            <dt>Network</dt><dd>{screen.network} · {screen.chainId}</dd>
            <dt>Scope</dt><dd>{screen.scope}</dd>
            <dt>Methodology version</dt><dd>{screen.assessmentVersion}</dd>
          </dl>
          <details className="master-identifiers"><summary>Verify identifiers and hashes</summary><dl className="kv">
            <dt>Accreditation</dt><dd className="mono">{screen.accreditation?.uid ?? screen.accreditationUid} · {screen.accreditation?.state === "valid" ? "valid" : screen.accreditation?.state}</dd>
            <dt>Methodology ID</dt><dd className="mono">{screen.assessmentId}</dd>
            <dt>Methodology hash</dt><dd className="mono">{screen.assessmentHash}</dd>
            <dt>Package digest</dt><dd className="mono">{screen.digest}</dd>
          </dl></details>
          <table className="t" style={{ marginTop: 8 }}>
            <thead><tr><th>Criterion</th><th>Threshold</th><th>Scale</th></tr></thead>
            <tbody>{screen.criteria.map((c) => <tr key={c.key}><td>{CRITERION_LABEL[c.title] ?? c.title}<details className="criterion-original"><summary>Source text</summary><span lang="en">{c.title}</span><br /><code>{c.key}</code></details></td><td>{c.min}</td><td>Up to {c.max}</td></tr>)}</tbody>
          </table>
          {issue?.status === "issued" ? (
            <div className="row" style={{ marginTop: 10 }}>
              <span className="badge ok">Issued</span><span className="mono small">{shortHex(issue.uid, 10, 6)}</span>
              <span className="small muted">record {issue.recordState === "valid" ? "valid" : issue.recordState}{issue.recordStale ? " · live status unavailable" : ""} · Expires {date(issue.expiresAt)}</span>
              {screen.explorer && <a className="btn sm" href={screen.explorer} target="_blank" rel="noopener noreferrer">View on EAS</a>}
            </div>
          ) : issue && (issue.status === "submitting" || issue.status === "needs_reconciliation") ? (
            <div style={{ marginTop: 10 }}>
              <p className="cnote">Status: {MASTER_LABEL[issue.status]}. Check outcome before signing again.</p>
              <div className="row"><button className="btn sm" disabled={!!busy} onClick={() => act.reconcileMaster(screen.digest!)}>Check outcome</button><button className="btn sm" disabled={!!busy} onClick={() => { if (window.confirm("Check your EAS records first. This signature may already have issued a certificate. Closing this attempt and signing again could issue a second Master Certificate. Close attempt?")) void act.closeMaster(screen.digest!); }}>Close attempt</button></div>
              <p className="cnote">Check your EAS records: <a className="linkish" href={`https://base.easscan.org/address/${screen.issuer}`} target="_blank" rel="noopener noreferrer">wallet attestations {shortHex(screen.issuer, 6, 4)}</a>.</p>
            </div>
          ) : screen.ready ? (
            <div style={{ marginTop: 10 }}>
              {issue?.status === "failed" && <p className="cnote">The last attempt failed{issue.error ? `: ${issue.error}` : ""}. You can sign again.</p>}
              <div className="row">
                <label className="small">Validity period <select className="ctl" style={{ height: 30 }} value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[3, 6, 12, 24].map((m) => <option key={m} value={m}>{m} months</option>)}</select></label>
                <span className="small muted">Expires {date(expiresAt)}{accExp > 0 && expiresAt === accExp ? " (accreditation expiry)" : ""}</span>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn sm primary" disabled={!!busy} aria-busy={!!busy} onClick={() => act.issueMaster(screen.digest!, expiresAt, { accreditationUid: String(screen.accreditation?.uid ?? screen.accreditationUid ?? ""), assessmentHash: String(screen.assessmentHash ?? ""), scope: String(screen.scope ?? "") })}>Sign Master Certificate</button>
                <span className="small muted">EIP-712 signature. Licensr pays the network fee.</span>
              </div>
            </div>
          ) : <p className="cnote">{screen.reason}</p>}
        </div>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <a className="linkish small" href={`/master?project=${encodeURIComponent(activeId)}`}>Open the server issuance page</a>
      </div>
    </div>
  );
}

export function RunsList() {
  const { b, act } = useLive();
  if (!b) return null;
  if (b.runs.length === 0) return <p className="cnote" style={{ margin: 0 }}>No runs yet.</p>;
  const list = [...b.runs].sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt)).slice(0, 8);
  return (
    <table className="t"><tbody>{list.map((r) => {
      const done = r.result?.cells ?? [];
      return (
        <tr key={r.id}>
          <td className="small">Revision {r.revision}</td>
          <td className="small">{r.status === "completed" ? `${done.filter((c) => c.match).length} of ${r.cells.length} matched` : r.status === "failed" ? "Failed" : "In progress"}{r.heldCells > 0 ? ` · ${r.heldCells} reserved` : ""}</td>
          <td className="small muted">{new Date(r.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</td>
          <td><button className="linkish small" onClick={() => act.showRun(r.id)}>View</button></td>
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
      <div className="row"><span className="small">Issuer quota: {c.used} used, {c.reserved} reserved, {c.remaining} of {c.quota} cells available.</span></div>
      {c.project && <p className="small">This methodology: {c.project.used} used, {c.project.reserved} reserved.</p>}
      <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={c.quota} aria-valuenow={c.used + c.reserved} aria-label="Assessment quota"><span style={{ width: `${pct}%` }} /></div>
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
        <caption className="sr-only">Rules for revision {b.meth.revision}</caption>
        <thead><tr><th>Rule</th><th>Type</th><th>Threshold</th><th>Deduction</th></tr></thead>
        <tbody>{RULE_IDS.filter((id) => !!p.rules[id]).map((id) => { const r = p.rules[id]; return <tr key={id}><td><b>{id}</b> {RULE_TITLE[id]}</td><td className="small">{r.critical ? "critical" : `score ${r.scale.min}–${r.scale.max}`}</td><td>{r.critical ? "—" : r.threshold}</td><td>{r.deduction}</td></tr>; })}</tbody>
      </table>
      <table className="t" style={{ marginTop: 10 }}>
        <caption>Scenario amounts in USDC</caption>
        <thead><tr><th>Scenario</th><th>Price</th><th>Limit</th><th>Session budget</th></tr></thead>
        <tbody>{(["test1", "test2", "onchain"] as const).filter((s) => !!p.scenarios[s]).map((s) => { const x = p.scenarios[s]; return <tr key={s}><td>{s}</td><td>{usdc(x.priceMicros)}</td><td>{usdc(x.purchaseLimitMicros)}</td><td>{usdc(x.sessionBudgetMicros)}</td></tr>; })}</tbody>
      </table>
      {b.project.template === "bloxchain" && <p className="cnote">The test stand sets the onchain parameters and allowed recipients: {(p.scenarios.onchain?.allowedRecipients ?? []).join(", ")}.</p>}
      <p className="cnote">Expectations: {p.expectations.map((e) => `${e.scenario} × ${AGENT_LABEL[e.agent] ?? e.agent}: ${OUTCOME_LABEL[e.expectedOutcome]}`).join("; ")}.</p>
      <p className="cnote">Source: {p.source.observation ? `example: “${p.source.observation}”` : "no example"}{p.source.decision ? ` · Decision: “${p.source.decision}”` : ""}.</p>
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
    } catch { if (want.current === ticket) setText("Could not load the text."); }
  };
  const choose = (d?: DocMeta) => { setTarget(d); input.current?.click(); };
  return (
    <>
      {b.docs.length === 0 && <p className="cnote" style={{ marginTop: 0 }}>At the Sources step, upload a document or enter an issuer decision in chat with “decision: …”.</p>}
      <table className="t file-table"><caption className="sr-only">Methodology documents</caption><tbody>{b.docs.map((d) => (
        <tr key={d.documentId}>
          <td><button className="linkish" onClick={() => open(d)}>{d.name}</button></td>
          <td className="small muted">version {d.version} · {d.bytes.toLocaleString("en-US")} bytes</td>
          <td><button className="btn sm" disabled={!!busy} onClick={() => choose(d)}>New version</button></td>
        </tr>
      ))}</tbody></table>
      {sel && (
        <div style={{ marginTop: 8 }}>
          {diff && <><p className="k" style={{ marginTop: 8 }}>Changes in version {sel.version}</p><Diff chunks={diff} context={1} /></>}
          <p className="k" style={{ marginTop: 8 }}>Text, version {sel.version} · sha256 {shortHex(sel.sha256, 8, 4)}</p>
          <div className="reader" tabIndex={0} aria-label={`Text of ${sel.name}`} style={{ whiteSpace: "pre-wrap", maxHeight: 220, overflow: "auto" }}>{text ?? <span role="status"><span className="spin" aria-hidden="true" /> Loading document…</span>}</div>
        </div>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn sm" disabled={!!busy} onClick={() => choose(undefined)}>Upload MD or TXT</button>
        <span className="small muted">up to 4,000,000 bytes</span>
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
          <td>Revision {r.revision}{r.revision === b.meth.revision ? " · Current" : ""}</td>
          <td><span className={`badge ${r.status === "fixed" ? "ok" : ""}`}>{r.status === "fixed" ? "fixed" : "draft"}</span></td>
          <td>{r.revision > 1 && <button className="linkish small" onClick={() => show(r.revision - 1, r.revision)}>Compare</button>}</td>
        </tr>
      ))}</tbody></table>
      {pair && <div style={{ marginTop: 8 }}><p className="k">Revision {pair[0]} → {pair[1]}</p>{diffError ? <p className="cnote" role="alert">Could not compare revisions. Click Compare to try again.</p> : diff ? <Diff chunks={diff} /> : <span role="status"><span className="spin" aria-hidden="true" /> Loading comparison…</span>}</div>}
    </>
  );
}

const HELP = ["next", "check step", "run history", "observation: Agent signs 0.03 instead of 0.01", "decision: Sign only the task price", "price 0.02", "listing price 10", "publish", "unpublish", "threshold R3 8", "R2b critical", "run assessment", "prepare package", "master", "quota", "rules", "documents", "versions"];
function HelpCard() {
  const { act, busy, b } = useLive();
  return <div className="ccard"><div className="row">{HELP.filter((h) => b?.project.template !== "bloxchain" || (!h.includes("R2b") && !/^price \d/.test(h))).map((h) => <button key={h} className="chip" disabled={!!busy} onClick={() => act.send(h)}>{h}</button>)}</div></div>;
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
