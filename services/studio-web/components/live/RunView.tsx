"use client";

import { useState } from "react";
import { api, AGENT_LABEL, OUTCOME_LABEL, shortHex, usdc, type Run, type RunCell } from "@/lib/api";

function cellOf(run: Run, scenario: string, agent: string): RunCell | undefined {
  return run.result?.cells.find((c) => c.scenario === scenario && c.agent === agent);
}

export function RunView({ run, projectId }: { run: Run; projectId: string }) {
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
    if (!detail) { try { setDetail(await api.run(projectId, run.id)); } catch { /* list data is enough */ } }
  };
  const journalLines = sel?.journalText ? sel.journalText.split("\n") : [];
  const marks = new Set((sel?.observations ?? []).map((o) => o.line));
  return (
    <div className="ccard">
      <div className="row" style={{ marginBottom: 8 }}>
        <b className="small">Run · Revision {run.revision}</b>
        {run.result && <span className="small muted">{run.result.mode === "stub" ? "Test stub" : "Test stand"}</span>}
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
