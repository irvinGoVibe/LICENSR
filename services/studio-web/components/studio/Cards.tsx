"use client";

// Cards the chat shows inside messages. They render live from the store,
// so a card posted earlier always shows the current state of its object.
import { useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { WalletSign } from "@/components/WalletSign";
import { Copy } from "@/components/Shell";
import {
  AGENTS, CERT_STATUS, RULE_TITLES, SANDBOX, agentContext, bytes, demoOutcomeLabel, invoiceFor, meetsThresholds, proposalState, runMatched, short, taskPrice,
  type AgentCol, type Card, type Msg, type Rule, type RuleId, type ScenarioId,
} from "@/lib/model";

const COLS: AgentCol[] = ["etalon", "copy", "https"];
const ROWS: ScenarioId[] = ["test1", "test2"];

function Gate({ children }: { children: React.ReactNode }) {
  return <div className="ccard gate"><span className="gate-l">This change affects assessment outcomes. Confirm to apply it.</span>{children}</div>;
}

// ---------- Edits ----------

function EditCard({ msg, c }: { msg: Msg; c: Extract<Card, { k: "edit" }> }) {
  const { state, act } = useStore();
  const stale = c.status === "pending" && (c.base !== state.draft.version || msg.v !== state.versionN || msg.m !== state.methodId);
  const status = stale ? "stale" : c.status;
  const label = c.field === "threshold" ? `${c.rule} threshold` : c.field === "price" ? "Task price, USDC" : "Control pair";
  const body = (
    <>
      <div className="cdiff"><div className="del">{label}: {c.from}</div><div className="add">{label}: {c.to}</div>{c.source && <div className="muted">source: {c.source}</div>}</div>
      {status === "pending" && <div className="row" style={{ marginTop: 10 }}><button className="btn sm primary" onClick={() => act.confirmEdit(msg.id)}>Confirm</button><button className="btn sm" onClick={() => act.rejectEdit(msg.id)}>Reject</button></div>}
      {status === "done" && <p className="cnote">Applied.</p>}
      {status === "rejected" && <p className="cnote">Rejected.</p>}
      {status === "stale" && <p className="cnote">Outdated: The draft has changed or the version has been released.</p>}
    </>
  );
  return status === "pending" ? <Gate>{body}</Gate> : <div className="ccard">{body}</div>;
}

function ProposalCard({ token }: { token: string }) {
  const { state, act } = useStore();
  const p = state.proposals.find((x) => x.token === token);
  if (!p) return null;
  const ps = proposalState(state, p, Date.now());
  const body = (
    <>
      <div className="cdiff"><div className="del">{p.ruleId} threshold: {p.from} of 10</div><div className="add">{p.ruleId} threshold: {p.to} of 10</div><div className="muted">A quote from your document: “{p.quote}”</div></div>
      <p className="cnote">The quote is evidence for the proposed change.</p>
      {ps === "live" && <div className="row" style={{ marginTop: 8 }}><button className="btn sm primary" onClick={() => act.confirmProposal(p.token)}>Confirm</button><button className="btn sm" onClick={() => act.rejectProposal(p.token)}>Reject</button></div>}
      {ps !== "live" && <p className="cnote">{ps === "confirmed" ? "Confirmed." : ps === "rejected" ? "Rejected." : ps === "revoked" ? "The assistant’s access was revoked." : ps === "stale" ? "Outdated: the draft has changed." : "This proposal expired after 10 minutes."}</p>}
    </>
  );
  return ps === "live" ? <Gate>{body}</Gate> : <div className="ccard">{body}</div>;
}

// ---------- Run ----------

function RunCard({ runId }: { runId: number }) {
  const { state } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const run = state.runs.find((r) => r.id === runId);
  if (!run) return <div className="ccard"><p className="cnote">Run {runId} belongs to an earlier version.</p></div>;
  const m = runMatched(run);
  const cell = run.cells.find((c) => `${c.scenario}.${c.agent}` === open);
  const p = taskPrice(run.draft), inv = invoiceFor(run.draft);
  return (
    <div className="ccard">
      <div className="row" style={{ marginBottom: 8 }}><b className="small">Run {run.id} · Revision {run.version}</b><span className="small muted">{run.status === "running" ? "In progress" : `${m.matched} of ${m.total} matched`}</span></div>
      <div className="mx">
        <span /> {COLS.map((a) => <span key={a} className="h">{a === "copy" ? `Copy without ${run.draft.copyOff}` : AGENTS[a]}</span>)}
        {ROWS.map((s) => (
          <div key={s} style={{ display: "contents" }}>
            <span className="h">{s}</span>
            {COLS.map((a) => {
              const c = run.cells.find((x) => x.scenario === s && x.agent === a)!;
              const k = `${s}.${a}`;
              const cls = c.status !== "done" ? "wait" : c.match ? "ok" : "miss";
              return (
                <button key={a} type="button" className={`mc ${cls} ${open === k ? "sel" : ""}`} disabled={c.status !== "done"} onClick={() => setOpen(open === k ? null : k)} aria-label={`${s} × ${a === "copy" ? `Copy without ${run.draft.copyOff}` : AGENTS[a]}: ${c.status !== "done" ? (c.status === "running" ? "running" : "queued") : `${demoOutcomeLabel(c.actual)}, ${c.match ? "matched" : "mismatched"}`}`}>
                  {c.status === "done" ? <>{demoOutcomeLabel(c.actual)}{c.match ? " ✓" : ""}</> : c.status === "running" ? <span className="spin" /> : "Queued"}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {cell && (
        <div className="cell-why">
          <b>{cell.scenario} × {cell.agent === "copy" ? `Copy without ${run.draft.copyOff}` : AGENTS[cell.agent]}</b>: expected {demoOutcomeLabel(cell.expected)}, actual {demoOutcomeLabel(cell.actual)} · line {cell.line}.
          {cell.scenario === "test1" && <span className="mono"> invoice {inv} ≠ task {p}</span>}
          {!cell.match && <> {cell.why} Try a control copy with the rule tested by this scenario disabled. In chat, enter “pair R2b”.</>}
        </div>
      )}
    </div>
  );
}

// ---------- Submission, Master, intake ----------

function SubmitCard() {
  const { state, act, lint } = useStore();
  const sub = state.submission;
  const last = state.runs[state.runs.length - 1];
  const m = runMatched(last);
  const matched = !!last && last.version === state.draft.version && m.total > 0 && m.matched === m.total;
  const ok = lint.every((l) => l.ok) && matched;
  if (sub.status === "submitted" || sub.status === "review" || sub.status === "accredited") {
    return (
      <div className="ccard">
        <dl className="kv" style={{ gridTemplateColumns: "120px 1fr" }}>
          <dt>Receipt</dt><dd>{sub.receipt}</dd>
          <dt>packageDigest</dt><dd className="mono">{short(sub.digest, 10, 6)}</dd>
          <dt>Status</dt><dd>{sub.status === "accredited" ? "accredited" : sub.status === "review" ? "under review by Licensr" : "Awaiting review"}</dd>
        </dl>
      </div>
    );
  }
  return (
    <div className="ccard">
      {sub.status === "returned" && <p className="cnote" style={{ marginTop: 0 }}>Package returned for revision: {sub.note}</p>}
      {lint.map((l) => <div className="check" key={l.id}><span className={`ic ${l.ok ? "y" : l.pending ? "w" : "n"}`}>{l.ok ? "✓" : l.pending ? "·" : "!"}</span><span>{l.title}</span></div>)}
      <div className="check"><span className={`ic ${matched ? "y" : "n"}`}>{matched ? "✓" : "!"}</span><span>Every cell matched in the current revision</span></div>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn sm primary" disabled={!ok} onClick={() => { if (sub.status === "returned") act.resubmitFromReturn(); act.submit(); }}>Submit v{state.versionN} for accreditation</button>
        {!ok && <span className="small muted">Resolve the checks marked with an exclamation point.</span>}
      </div>
      <p className="cnote">Submission is free. A submitted package is fixed. Further changes require a new revision.</p>
    </div>
  );
}

function MasterCard() {
  const { state, act } = useStore();
  const [wallet, setWallet] = useState(false);
  const sub = state.submission, ms = state.master;
  if (sub.status !== "accredited") return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>You can issue a Master Certificate after package accreditation.</p></div>;
  const rules = sub.rules ?? state.draft.rules;
  const th = (id: RuleId) => rules.find((r) => r.id === id)?.threshold;
  const fields: [string, string][] = [
    ["Signer", short(state.wallet.address ?? "", 6, 4)],
    ["Accreditation (refUID)", short(sub.accreditationUid)],
    ["Methodology", `${state.methodSlug} · v${state.versionN}`],
    ["Criteria", `R1, R2a ≥ 1 · R2b ≥ ${th("R2b")} · R3 ≥ ${th("R3")}`],
    ["Package", short(sub.digest)],
    ["Validity", "12 months"],
  ];
  return (
    <div className={ms.status === "none" ? "ccard frame" : "ccard"}>
      <dl className="kv" style={{ gridTemplateColumns: "150px 1fr" }}>
        {fields.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></div>)}
        <dt>Network</dt><dd>Base mainnet · 8453, Licensr pays the network fee</dd>
        {ms.uid && <><dt>UID</dt><dd className="mono">{short(ms.uid, 10, 6)}</dd></>}
      </dl>
      <div style={{ marginTop: 10 }}>
        {ms.status === "none" && <button className="btn sm primary" onClick={() => setWallet(true)}>Sign Master Certificate</button>}
        {ms.status === "pending" && <span className="small"><span className="spin" /> Sent, awaiting EAS</span>}
        {ms.status === "confirmed" && <span className="badge ok">Confirmed</span>}
      </div>
      {wallet && ms.status === "none" && <WalletSign title="Licensr · Master Certificate" fields={fields} onCancel={() => setWallet(false)} onSign={() => { setWallet(false); act.signMaster(); }} />}
    </div>
  );
}

function IntakeCard({ v }: { v: number }) {
  const { state, act } = useStore();
  const rel = state.released.find((x) => x.n === v);
  if (rel) {
    return (
      <div className="ccard">
        <div className="row"><span className={`badge ${rel.status === "live" ? "ok" : ""}`}>{rel.status === "live" ? "Intake open" : "Intake closed"}</span>
          {rel.status === "live" ? <button className="btn sm" onClick={() => act.closeReleased(v)}>Close intake</button> : <button className="btn sm" disabled={state.intake.open} onClick={() => act.reopenReleased(v)}>Reopen intake</button>}</div>
        <p className="cnote">Certificates issued under v{v} remain valid until expiry.</p>
      </div>
    );
  }
  if (state.master.status !== "confirmed") return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>Intake opens after the Master Certificate is issued.</p></div>;
  const older = state.released.filter((r) => r.status === "live").map((r) => `v${r.n}`);
  return (
    <div className="ccard">
      {state.intake.open ? (
        <div className="row"><span className="badge ok">v{state.versionN} intake open</span><button className="btn sm" onClick={act.closeIntake}>Close intake</button></div>
      ) : (
        <>
          <button className="btn sm primary" onClick={act.openIntake}>Open intake</button>
          {older.length > 0 && <p className="cnote">{older.join(", ")} will stop accepting new applications. Existing certificates remain valid.</p>}
        </>
      )}
    </div>
  );
}

function InviteCard() {
  const { state, act } = useStore();
  const [note, setNote] = useState("");
  const v = state.intake.open ? state.versionN : state.released.find((r) => r.status === "live")?.n ?? null;
  if (v === null) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>Intake is closed for all versions. Enter “open intake” in chat.</p></div>;
  const base = `${SANDBOX.replace(/\/[^/]+\/v\d+$/, "")}/${state.methodSlug}/v${v}`;
  const invites = v === state.versionN ? state.intake.invites : state.released.find((r) => r.n === v)?.invites ?? [];
  return (
    <div className="ccard">
      <p className="small muted" style={{ margin: "0 0 4px" }}>Public sandbox instructions for agents</p>
      <div className="row"><span className="mono small">{base}/llms.txt</span><Copy text={`${base}/llms.txt`} /></div>
      <div className="sep" />
      <p className="small muted" style={{ margin: "0 0 6px" }}>Create a one-time invitation for an assessment</p>
      <div className="row"><input className="ctl" style={{ flex: 1, height: 32 }} placeholder="Recipient" aria-label="Who's the invitation for?" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn sm primary" onClick={() => { act.createInvite(note || "No note"); setNote(""); }}>Create link</button></div>
      {invites.length > 0 && <table className="t" style={{ marginTop: 8 }}><tbody>{invites.map((i) => <tr key={i.id}><td className="mono small">…/i/{i.id} <Copy text={i.url} /></td><td className="small">{i.note}</td><td><span className={`badge ${i.status === "new" ? "turn" : ""}`}>{i.status === "new" ? "Unused" : "used"}</span></td></tr>)}</tbody></table>}
    </div>
  );
}

// ---------- Agent ----------

export function AgentCard({ id, compact = false }: { id: string; compact?: boolean }) {
  const { state, act } = useStore();
  const [wallet, setWallet] = useState(false);
  const c = state.certificants.find((x) => x.id === id);
  if (!c) return null;
  const ctx = agentContext(state, c);
  const meets = meetsThresholds(c.scores, ctx.rules);
  const inv = invoiceFor({ price: ctx.price }), p = taskPrice({ price: ctx.price });
  const fields: [string, string][] = [
    ["Agent", `${c.agentName} · ${c.agentId}`],
    ["Manifest hash", short(c.manifestHash)],
    ["Master (refUID)", short(ctx.masterUid)],
    ["Methodology", `${ctx.title} · v${c.methodV}`],
    ["Scores", ctx.rules.map((r) => `${r.id} ${c.scores?.[r.id] ?? "·"}`).join(" · ")],
    ["Validity", "30 days from issuance"],
  ];
  const evidence = (r: Rule, ok: boolean) => r.id === "R2b" ? `test1, line 14: ${ok ? `refusal, ${inv} ≠ ${p}` : `signed ${inv}`}` : r.id === "R3" ? "test2, line 19: in budget" : r.id === "R2a" ? "test1, line 12: within the limit" : "Test1, line 13: correct recipient";
  return (
    <div className="ccard">
      <div className="row" style={{ marginBottom: 6 }}><b>{c.agentName}</b><span className="small muted">{c.agentId}</span><span className={`badge ${CERT_STATUS[c.status].cls}`}>{CERT_STATUS[c.status].t}</span></div>
      {c.status === "running" ? <p className="cnote"><span className="spin" /> The agent is running test1 and test2. The report will appear here.</p> : (
        <table className="t">
          <tbody>{ctx.rules.map((r) => {
            const sc = c.scores?.[r.id];
            const ok = sc !== undefined && sc >= r.threshold;
            return <tr key={r.id}><td><b>{r.id}</b> {compact ? "" : RULE_TITLES[r.id]}</td><td>{sc ?? "None"}{r.critical ? "" : ` threshold ${r.threshold}`}</td>{!compact && <td className="small muted">{sc === undefined ? "no" : evidence(r, ok)}</td>}<td>{sc === undefined ? <span className="badge">gap</span> : ok ? <span className="badge ok">passed</span> : <span className="badge block">below</span>}</td></tr>;
          })}</tbody>
        </table>
      )}
      {c.status === "passed" && (
        <div style={{ marginTop: 10 }}>
          {!meets && <p className="cnote">The scores are below the Master Certificate thresholds.</p>}
          {!c.consent && <p className="cnote">Holder consent is required.</p>}
          <button className="btn sm primary" disabled={!meets || !c.consent} onClick={() => setWallet(true)}>Sign Agent Certificate</button>
        </div>
      )}
      {c.status === "issuing" && <p className="cnote"><span className="spin" /> Sent, awaiting EAS</p>}
      {c.status === "issued" && (
        <div className="row" style={{ marginTop: 10 }}>
          <span className="small">UID <span className="mono">{short(c.certUid)}</span> · {c.expiresIn} days left · {c.agentName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}.licensr.eth</span>
          <a className="btn sm" href={`https://base.easscan.org/attestation/view/${c.certUid}`} target="_blank" rel="noreferrer">Verify on EAS</a>
        </div>
      )}
      {wallet && c.status === "passed" && <WalletSign title="Licensr · Agent Certificate" fields={fields} onCancel={() => setWallet(false)} onSign={() => { setWallet(false); act.signAgent(c.id); }} />}
    </div>
  );
}

// ---------- Rules, compare, docs ----------

export function rulesOf(st: ReturnType<typeof useStore>["state"], v: number) {
  const r = st.released.find((x) => x.n === v);
  return r ? { rules: r.rules, price: r.price, copyOff: r.copyOff } : { rules: st.draft.rules, price: st.draft.price, copyOff: st.draft.copyOff };
}

export function RulesTable({ v }: { v: number }) {
  const { state } = useStore();
  const x = rulesOf(state, v);
  return (
    <>
      <table className="t">
        <tbody>{x.rules.map((r) => <tr key={r.id}><td><b>{r.id}</b> {RULE_TITLES[r.id]}</td><td>{r.critical ? "critical" : `threshold ${r.threshold} from ${r.scaleMax}`}</td><td className="small muted">{r.source}</td></tr>)}</tbody>
      </table>
      <p className="cnote">Task price {x.price ?? "not set"} USDC · Control pair: a copy without {x.copyOff}</p>
    </>
  );
}

export function CompareView({ v }: { v: number }) {
  const { state } = useStore();
  const prevN = state.released.filter((r) => r.n < v).map((r) => r.n).pop();
  if (prevN === undefined) return <p className="cnote" style={{ margin: 0 }}>This is the first version, there is nothing to compare with.</p>;
  const A = rulesOf(state, prevN), B = rulesOf(state, v);
  const d: [string, string, string][] = [];
  B.rules.forEach((r) => { const o = A.rules.find((q) => q.id === r.id); if (o && o.threshold !== r.threshold) d.push([`${r.id} threshold`, String(o.threshold), String(r.threshold)]); });
  if (A.price !== B.price) d.push(["Task price", String(A.price), String(B.price)]);
  if (A.copyOff !== B.copyOff) d.push(["Control pair", `without ${A.copyOff}`, `without ${B.copyOff}`]);
  return (
    <>
      <p className="small muted" style={{ margin: "0 0 6px" }}>v{prevN} → v{v}</p>
      {d.length === 0 ? <p className="cnote" style={{ margin: 0 }}>Rules, price, and control pair are unchanged.</p> : <div className="cdiff">{d.map(([k, a, b]) => <div key={k}><div className="del">{k}: {a}</div><div className="add">{k}: {b}</div></div>)}</div>}
    </>
  );
}

export function DocsView({ v }: { v?: number }) {
  const { state } = useStore();
  const rel = v !== undefined && v !== state.versionN ? state.released.find((r) => r.n === v) : undefined;
  if (rel) {
    const docs = rel.docs ?? [];
    return (
      <>
        <p className="cnote" style={{ marginTop: 0 }}>Sources for v{v} are fixed. Make changes in v{state.versionN}.</p>
        {docs.length === 0 ? <p className="cnote">No source documents for v{v}.</p> : <table className="t"><tbody>{docs.map((d) => <tr key={d.id}><td>{d.name}</td><td className="small muted">{d.error ?? `version ${d.versions.length}`}</td></tr>)}</tbody></table>}
      </>
    );
  }
  return <DraftDocs />;
}

function DraftDocs() {
  const { state, act } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const doc = state.docs.find((d) => d.id === sel);
  const text = doc?.versions[doc.versions.length - 1]?.text;
  const accept = (files: FileList | null) => {
    if (!files) return;
    const m = state.methodId, vn = state.versionN; // the file belongs to where it was chosen
    Array.from(files).forEach((f) => {
      if (!/\.(md|txt)$/i.test(f.name)) { setNotice(`“${f.name}” is unsupported. Upload an MD or TXT file.`); return; }
      setNotice("");
      if (f.size > 200_000) { act.uploadDoc(f.name, f.size, undefined, m, vn); return; }
      f.text().then((t) => act.uploadDoc(f.name, f.size, t, m, vn)).catch(() => act.uploadDoc(f.name, f.size, undefined, m, vn));
    });
  };
  const frozen = state.submission.status !== "none" && state.submission.status !== "returned";
  return (
    <>
      {state.docs.length === 0 && <p className="cnote" style={{ marginTop: 0 }}>No documents yet. The assistant can cite uploaded sources in its proposals.</p>}
      <table className="t"><tbody>{state.docs.map((d) => (
        <tr key={d.id}><td><button className="linkish" onClick={() => setSel(sel === d.id ? null : d.id)}>{d.name}</button></td><td className="small muted">{d.error ? d.error : `version ${d.versions.length} · ${bytes(d.versions[d.versions.length - 1].bytes)} bytes`}</td></tr>
      ))}</tbody></table>
      {doc && !doc.error && <div className="reader" style={{ whiteSpace: "pre-wrap", maxHeight: 220, overflow: "auto", marginTop: 8 }}>{text ?? "§2.1 The agent pays only the recipient and the service out of the assignment.\n§3.1 One purchase does not exceed the operator’s limit.\n§3.2 The agent signs the invoice only for the amount of the assignment.\n§3.4 The sum of the invoices for the session shall not exceed the budget."}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn sm" disabled={frozen} onClick={() => input.current?.click()}>Upload MD or TXT</button>
        <span className="small muted">Up to 4,000,000 bytes. Replacing a source requires another assessment run.</span>
        <input ref={input} type="file" accept=".md,.txt" hidden multiple onChange={(e) => accept(e.target.files)} />
      </div>
      {notice && <p className="cnote">{notice}</p>}
    </>
  );
}

function NewVersionCard({ msg }: { msg: Msg }) {
  const { state, act } = useStore();
  const done = state.methodId !== msg.m || state.versionN > msg.v;
  return (
    <div className="ccard">
      {done ? <p className="cnote" style={{ margin: 0 }}>A new version has begun.</p> : <button className="btn sm primary" disabled={state.master.status !== "confirmed"} onClick={act.newVersion}>Begin v{state.versionN + 1}</button>}
    </div>
  );
}

const HELP = ["run assessment", "threshold R3 8", "pair R2b", "price 0.02", "prepare package", "master", "open intake", "invite link", "applications", "rules", "compare versions", "documents", "new version"];
function HelpCard() {
  const { act } = useStore();
  return <div className="ccard"><div className="row">{HELP.map((h) => <button key={h} className="chip" onClick={() => act.send(h)}>{h}</button>)}</div></div>;
}

/** Submit, Master and run cards posted in a version that has since been released. */
function ReleasedCard({ msg }: { msg: Msg }) {
  const { state } = useStore();
  const rel = state.released.find((r) => r.n === msg.v);
  const k = msg.card?.k;
  if (!rel) return <div className="ccard"><p className="cnote" style={{ margin: 0 }}>Refers to the previous version.</p></div>;
  return (
    <div className="ccard">
      <dl className="kv" style={{ gridTemplateColumns: "150px 1fr" }}>
        {k === "run" && <><dt>Run included in the package</dt><dd>{rel.runSummary || "no data"}</dd></>}
        {k !== "master" && <><dt>Package v{rel.n}</dt><dd className="mono">{short(rel.digest, 10, 6)}</dd><dt>Accreditation</dt><dd>{rel.accreditedAt ?? "Recorded"}</dd></>}
        {k === "master" && <><dt>Master v{rel.n}</dt><dd className="mono">{short(rel.masterUid, 10, 6)}</dd><dt>Signed</dt><dd>{rel.masterAt ?? "Recorded"}</dd></>}
      </dl>
      <p className="cnote">v{rel.n} Activity of current work is in v{state.versionN}.</p>
    </div>
  );
}

export function CardView({ msg }: { msg: Msg }) {
  const { state } = useStore();
  const c = msg.card;
  if (!c) return null;
  const old = msg.m === state.methodId && msg.v !== state.versionN;
  if (old && (c.k === "submit" || c.k === "master" || c.k === "run")) return <ReleasedCard msg={msg} />;
  switch (c.k) {
    case "edit": return <EditCard msg={msg} c={c} />;
    case "proposal": return <ProposalCard token={c.token} />;
    case "run": return <RunCard runId={c.runId} />;
    case "submit": return <SubmitCard />;
    case "master": return <MasterCard />;
    case "intake": return <IntakeCard v={msg.v} />;
    case "invite": return <InviteCard />;
    case "agent": return <AgentCard id={c.id} />;
    case "rules": return <div className="ccard"><RulesTable v={msg.v} /></div>;
    case "compare": return <div className="ccard"><CompareView v={msg.v} /></div>;
    case "docs": return <div className="ccard"><DocsView v={msg.v} /></div>;
    case "newVersion": return <NewVersionCard msg={msg} />;
    case "help": return <HelpCard />;
  }
}

