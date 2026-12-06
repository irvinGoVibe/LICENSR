"use client";

import { useEffect, useRef, useState } from "react";
import { BASE } from "@/lib/base";
import { LiveProvider, useLive } from "@/lib/live";
import { stepReason, STEPS, STEP_LABEL, STEP_QUESTION, shortHex, type Profile } from "@/lib/api";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import { Modal } from "@/components/Modal";
import { CountersView, DocsPanel, LiveCardView, MasterView, RulesView, RunsList, StepView, VersionsPanel } from "@/components/live/LiveCards";
import { StudioPassword } from "@/components/auth/StudioPassword";
import { WalletSignIn } from "@/components/auth/SignIn";
import { WorkflowCabinet } from "@/components/live/WorkflowCabinet";
import { ListingPanel } from "@/components/live/ListingPanel";

function Logo() {
  return <><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="Licensr" /></>;
}

// ---------- Sign-in and access ----------

function Center({ children }: { children: React.ReactNode }) {
  return <div className="lgate live-gate"><div className="lgate-in"><div className="s-brand" style={{ border: 0, padding: 0, height: "auto", marginBottom: 20 }}><Logo /><span>Studio</span></div>{children}</div></div>;
}

function SignIn({ onPreview }: { onPreview: () => void }) {
  const { act } = useLive();
  const [password, setPassword] = useState(false);
  return (
    <div className="signin-page" lang="en">
      <header className="signin-brand"><Logo /><span>Studio</span></header>
      <main className="signin-layout" aria-labelledby="signin-title">
        <div className="signin-art" aria-hidden="true">
          <img src={`${BASE}/brand/studio-workflow.webp`} alt="" width={1374} height={1145} fetchPriority="high" />
        </div>
        <section className="signin-content">
          <div className="signin-copy">
            <h1 id="signin-title">AI agent <span className="signin-title-line">certification<span className="dot">.</span></span></h1>
            <p className="signin-lead">Build and test assessment methodologies.</p>
            <WalletSignIn onDone={() => void act.boot()} />
            <div style={{ margin: "16px 0" }}><button className="btn" onClick={() => setPassword(true)}>Sign in with password</button></div>
            {password && <StudioPassword onClose={() => setPassword(false)} onSignIn={act.boot} />}
            <button type="button" className="linkish" onClick={onPreview}>Explore workflows</button>
          </div>
        </section>
      </main>
    </div>
  );
}

/** Sign out; if the server did not confirm it, say so and stay: the session cookie may still be live. */
function LogoutButton({ style }: { style?: React.CSSProperties }) {
  const { act } = useLive();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const out = async () => { setState("busy"); if (!(await act.logout())) setState("failed"); };
  return (
    <>
      <button type="button" className="linkish small" onClick={out} disabled={state === "busy"} style={style}>{state === "busy" ? "Signing out…" : "Sign out"}</button>
      {state === "failed" && <span className="s-warn small" role="alert" style={{ flexBasis: "100%" }}>The exit isn't complete: the server hasn't confirmed it, the session is still active. Check the link and press "Exit" again.</span>}
    </>
  );
}

/** Licensr admin pages, as on the server sign-in page. */
function AdminLinks() {
  const { session } = useLive();
  if (!session?.admin) return null;
  return <span className="small"><a className="linkish" href="/admin">Issuer applications</a> · <a className="linkish" href="/admin/accreditation">Package accreditation</a></span>;
}

const STATUS_LABEL: Record<string, string> = { draft: "draft", submitted: "under review by Licensr", needs_info: "Needs clarification", approved: "approved", rejected: "rejected" };

function Application({ onClose }: { onClose: () => void }) {
  const { issuer, act, busy, session, lastError } = useLive();
  const [f, setF] = useState<Profile>(issuer?.profile ?? { name: "", contact: "", expertise: "", experience: "", links: [] });
  const [links, setLinks] = useState((issuer?.profile.links ?? []).join("\n"));
  const [saved, setSaved] = useState(false);
  if (!issuer) return null;
  const st = issuer.status;
  const canEdit = st === "draft" || st === "needs_info" || st === "rejected";
  const profile = (): Profile => ({ ...f, links: links.split(/\s+/).map((x) => x.trim()).filter(Boolean) });
  const save = async () => { setSaved(await act.saveProfile(profile())); };
  const submit = async () => { if (await act.saveProfile(profile())) await act.submitApplication(); };
  const ready = f.name.trim() && f.contact.trim() && f.expertise.trim() && f.experience.trim();
  const app = issuer.application;
  const field = (k: keyof Omit<Profile, "links">, label: string, area = false) => (
    <label className="lfield"><span>{label}</span>{area
      ? <textarea className="ctl" rows={3} value={f[k]} disabled={!canEdit} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setSaved(false); }} />
      : <input className="ctl" value={f[k]} disabled={!canEdit} data-autofocus={k === "name" && canEdit ? "" : undefined} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setSaved(false); }} />}</label>
  );
  return (
    <Modal label="Test stand and MCP access" className="modal issuer-access" onClose={onClose}>
      <h3>Test stand and MCP access</h3>
      <p className="muted small">Wallet <span className="mono">{shortHex(session?.address)}</span> · Status: <b>{STATUS_LABEL[st]}</b></p>
      {st === "draft" && <p className="muted small">Apply to run assessments and connect MCP assistants.</p>}
      {app?.adminComment && <p className="cnote">Licensr feedback: {app.adminComment}</p>}
      {st === "submitted" && <p className="cnote">Licensr is reviewing the application. This page updates when a decision is available.</p>}
      {lastError && <p className="s-warn" role="alert" style={{ marginTop: 12 }}>{lastError}</p>}
      <div className="lform">
        {field("name", "Name or organization")}
        {field("contact", "Contact")}
        {field("expertise", "Expertise: Which agents and risks do you assess?", true)}
        {field("experience", "Experience", true)}
        <label className="lfield"><span>HTTPS links, one per line</span><textarea className="ctl" rows={2} value={links} disabled={!canEdit} onChange={(e) => { setLinks(e.target.value); setSaved(false); }} /></label>
      </div>
      {canEdit && (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={!ready || !!busy} onClick={submit}>{st === "needs_info" ? "Submit clarification" : "Submit application"}</button>
          <button className="btn" disabled={!!busy} onClick={save}>{saved ? "Saved" : "Save draft"}</button>
        </div>
      )}
      <div className="row" style={{ marginTop: 16 }}><button className="linkish small" onClick={() => void act.pollIssuer()}>Refresh status</button><button className="btn sm" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

// ---------- 1. Left ----------

function Left({ onPick, onAccess, onBack }: { onPick: () => void; onAccess: () => void; onBack: () => void }) {
  const { projects, activeId, b, act, session, issuer, grants } = useLive();
  const pending = b?.proposals.filter((p) => p.status === "pending" && b.meth.revision === p.baseRevision && Date.now() - Date.parse(p.createdAt) < 600_000) ?? [];
  const live = grants.filter((g) => !g.revokedAt);
  const todo: { id: string; t: string; d: string; go: () => void }[] = [
    ...pending.map((p) => ({ id: p.id, t: p.proposedBy.startsWith("mcp:") ? `Assistant: ${p.reason}` : p.reason, d: "confirm", go: () => act.showProposal(p.id) })),
  ];
  if (b && b.step.nextStep && b.step.step !== "submitted") todo.push({ id: "step", t: `${STEP_LABEL[b.step.step]} is ready`, d: "next", go: () => act.advance() });
  if (b?.reviews.some((r) => r.masterStatus === "needs_reconciliation" || r.masterStatus === "submitting")) todo.push({ id: "master-check", t: "Master Certificate signature pending verification", d: "Check status", go: () => act.send("master") });
  if (b?.reviews.some((r) => r.issuanceOpen)) todo.push({ id: "master", t: "Accreditation approved", d: "Sign Master Certificate", go: () => act.send("master") });
  return (
    <aside className="s-left" id="live-methods" aria-label="Methodologies" tabIndex={-1}>
      <button className="s-close l btn sm" onClick={onPick} aria-label="Close methodologies">Close ×</button>
      <div className="s-brand"><Logo /><span>Studio</span></div>
      <div className="s-scroll">
        <div className="sh">Needs your attention {todo.length > 0 && <span className="cnt">{todo.length}</span>}</div>
        {todo.length === 0 ? <p className="none">No action needed.</p> : todo.map((x) => <button key={x.id} type="button" className="it" onClick={() => { x.go(); onPick(); }}><span className="mk sig" /><span className="t">{x.t}</span><small>{x.d}</small></button>)}

        <div className="sh">My methodologies <small>{projects.length}</small></div>
        {projects.map((p) => {
          const active = p.id === activeId;
          const step = active && b ? b.step.step : p.step?.step;
          return (
            <div key={p.id}>
              <button type="button" className={`it m ${active ? "on" : ""}`} aria-current={active} onClick={() => { void act.select(p.id); onPick(); }}><span className="t">{p.name}</span>{step && <small>{STEP_LABEL[step].toLowerCase()}</small>}</button>
              {active && b && b.revisions.filter((r) => r.status === "fixed").map((r) => (
                <div key={r.revision} className="it v" style={{ cursor: "default" }}><span className="mk" /><span className="t">Revision {r.revision}</span><small>fixed{b.reviews.some((x) => x.revision === r.revision) ? " • submitted" : ""}</small></div>
              ))}
            </div>
          );
        })}
        <button type="button" className="btn sm" onClick={onBack}>Back to workflows</button>
      </div>
      <div className="s-foot">
        <span><span className={`mk ${live.length ? "live" : ""}`} /> {live.length ? `MCP assistants: ${live.length}` : "No assistant connected"}</span>
        {issuer && issuer.status !== "approved" && <button type="button" className="linkish small" onClick={onAccess}>Test stand and MCP access</button>}
        <div className="s-theme"><ThemeSwitch /></div>
        <span className="small mono muted">{shortHex(session?.address)} · Base mainnet</span>
        <AdminLinks />
        <LogoutButton style={{ justifySelf: "start" }} />
      </div>
    </aside>
  );
}

// ---------- 2. Chat ----------

function Chat({ onLeft, onRight, left, right }: { onLeft: () => void; onRight: () => void; left: boolean; right: boolean }) {
  const { b, chat, act, busy } = useLive();
  const [text, setText] = useState("");
  const [src, setSrc] = useState<"all" | "here" | "mcp">("all");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat.length]);
  const msgs = chat.filter((m) => src === "all" || (src === "mcp" ? m.from === "mcp" : m.from !== "mcp")).filter((m, i, all) => {
    const next = all[i + 1];
    return !next || m.from === "me" || m.from !== next.from || m.text !== next.text || JSON.stringify(m.card) !== JSON.stringify(next.card);
  });
  const cardKey = (m: (typeof msgs)[number]) => m.card && (m.card.k === "proposal" || m.card.k === "run" ? `${m.card.k}:${m.card.id}` : m.card.k);
  const latest = new Map(msgs.filter((m) => m.card).map((m) => [cardKey(m), m.id]));
  const repeated = (m: (typeof msgs)[number]) => m.card && ["docs", "rules", "master", "listing", "versions", "counters", "runs", "proposal", "run"].includes(m.card.k) && latest.get(cardKey(m)) !== m.id;
  const step = b?.step;
  const chips = !step ? [] : [
    step.nextStep ? "next" : step.step === "run" ? "run assessment" : step.step === "verified_package" ? "submit package" : step.step === "sources" ? "decision: " : step.step === "submitted" ? "master" : "check step",
    "check step", ...(step.step === "submitted" ? ["listing"] : []), "rules", "documents", "versions", "quota",
  ].filter((v, i, a) => a.indexOf(v) === i);
  const go = (t: string) => { if (busy) return; if (t.endsWith(": ")) { setText(t); return; } void act.send(t); };
  const submit = () => { const t = text.trim(); if (!t || busy) return; setText(""); void act.send(t); };
  const WHO: Record<string, string> = { ai: "Studio Assistant", mcp: "MCP Assistant", licensr: "Licensr", stand: "Test stand" };
  return (
    <main className="s-center">
      <div className="s-ctx">
        <button className="s-tgl l" onClick={onLeft} aria-label="Methodologies" aria-expanded={left} aria-controls="live-methods">☰</button>
        <b title={b?.project.name}>{b ? b.project.name : "Studio"}</b>
        {b && <span className="badge">{STEP_LABEL[b.step.step].toLowerCase()}</span>}
        {b && <span className="small muted s-revision">Revision {b.meth.revision}{b.meth.status === "fixed" ? " • fixed" : ""}</span>}
        <span style={{ marginLeft: "auto" }} />
        <span className="theme hide-s" role="group" aria-label="Message source">{(["all", "here", "mcp"] as const).map((v) => <button key={v} type="button" aria-pressed={src === v} onClick={() => setSrc(v)}>{v === "all" ? "All" : v === "here" ? "Studio" : "MCP"}</button>)}</span>
        <button className="s-tgl r" onClick={onRight} aria-label="Status" aria-expanded={right} aria-controls="live-state">▥</button>
      </div>
      <div className="s-thread" role="log" aria-label="Methodology chat" aria-relevant="additions">
        {!b ? (
          <div className="s-empty"><h3>Create your first methodology</h3><p className="muted">Select New methodology and choose a template.</p></div>
        ) : msgs.length === 0 ? (
          <div className="s-empty"><h3>{b.project.name}</h3><p className="muted">{b.project.template === "bloxchain" && b.step.step === "scenarios" ? "Confirm the expected outcomes for Based and Full Port to fix the revision." : STEP_QUESTION[b.step.step]}</p><p className="muted small">Use a short command below, or connect an MCP assistant for open-ended requests.</p></div>
        ) : msgs.map((m) => (
          <div key={m.id} className={`s-msg ${m.from === "me" ? "me" : "them"} from-${m.from}`}>
            {m.from !== "me" && <div className="who">{m.from === "mcp" ? <span className="badge">MCP Assistant</span> : WHO[m.from]} <span className="muted">{m.at}</span></div>}
            <div className="bubble">{m.text}{m.card && (repeated(m) ? m.text.trim().endsWith(":") && <p className="cnote">See the latest details below.</p> : <LiveCardView msg={m} />)}</div>
          </div>
        ))}
        {busy && <div className="s-msg them"><div className="bubble"><span className="spin" aria-hidden="true" /> {busy}…</div></div>}
        <div ref={end} />
      </div>
      <div className="s-input">
        {chips.length > 0 && <div className="chips">{chips.map((c, i) => <button key={c} type="button" className={`chip ${i === 0 ? "next" : ""}`} disabled={!!busy} onClick={() => go(c)}>{c.trim()}</button>)}</div>}
        <div className="box">
          <textarea value={text} placeholder={b ? "Enter a command…" : "Create a methodology first"} aria-label="Message. Enter to send, Shift+Enter for a new line" disabled={!b} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          <button className="send" aria-label="Send" disabled={!b || !text.trim() || !!busy} onClick={submit}>↑</button>
        </div>
      </div>
    </main>
  );
}

// ---------- 3. Right ----------

type Tab = "step" | "rules" | "docs" | "versions" | "submit" | "listing" | "mcp";

type Client = "claude" | "chatgpt" | "cursor" | "copilot" | "code";
const CLIENTS: [Client, string][] = [["claude", "Claude"], ["chatgpt", "ChatGPT"], ["copilot", "Copilot in VS Code"], ["cursor", "Cursor"], ["code", "Claude Code"]];

function Steps({ c, url }: { c: Client; url: string }) {
  const code = (t: string) => <pre className="reader mono" style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: "6px 0" }}>{t}</pre>;
  if (c === "claude") return <ol className="lsteps"><li>Claude: Customize → Connectors → + Add → Add custom connector. In an organization, an owner or authorized member can add the connector.</li><li>Use <code className="mono">{url}</code> with OAuth and automatic registration (DCR). Leave the client ID and secret blank.</li><li>On the consent page, sign in with the issuer wallet, select a methodology and permissions, then click Allow.</li></ol>;
  if (c === "chatgpt") return <ol className="lsteps"><li>ChatGPT in the browser: Plugins → “+” → Add custom MCP server. In the older interface: Settings → Apps → Create. Availability depends on your plan and workspace permissions.</li><li>Use <code className="mono">{url}</code> with OAuth.</li><li>Log in with your wallet on the consent page, select a methodology and permissions. After checking the tools, create a connection and select it in the new chat.</li></ol>;
  if (c === "copilot") return <ol className="lsteps"><li>In the project, create <code className="mono">.vscode/mcp.json</code>: {code(`{\n  "servers": {\n    "licensr": { "type": "http", "url": "${url}" }\n  }\n}`)}</li><li>Click Start to open the Licensr consent page.</li><li>Enable the Licensr tools in Copilot Agent mode.</li></ol>;
  if (c === "cursor") return <ol className="lsteps"><li>Add this to <code className="mono">~/.cursor/mcp.json</code>: {code(`{\n  "mcpServers": {\n    "licensr": { "url": "${url}" }\n  }\n}`)}</li><li>In MCP settings, sign in to Licensr and grant access.</li><li className="muted">If Cursor uses a callback with the scheme <code className="mono">cursor://</code>, the server will reject it: it only accepts HTTPS and local HTTP. Use Claude Code or Copilot in that case.</li></ol>;
  return <ol className="lsteps"><li>In a terminal: {code(`claude mcp add --transport http licensr ${url}`)}</li><li>In Claude Code, execute <code className="mono">/mcp</code> → licensr → Authenticate.</li></ol>;
}

function ConnectorPanel() {
  const { grants, act, busy, b } = useLive();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [client, setClient] = useState<Client>("claude");
  useEffect(() => { setOrigin(window.location.origin); void act.reloadGrants(); }, [act]);
  const url = `${origin}/mcp`;
  const local = origin && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(origin).hostname);
  const live = grants.filter((g) => !g.revokedAt);
  return (
    <>
      <p className="small" style={{ margin: 0 }}>Connect an AI assistant to read the methodology, check the current step, and propose changes. You have 10 minutes to review a proposal here.</p>
      <p className="k" style={{ marginTop: 12 }}>MCP connector URL</p>
      <div className="row"><code className="mono small" style={{ wordBreak: "break-all" }}>{url}</code><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => undefined); }}>{copied ? "Copied" : "Copy"}</button></div>
      <div className="theme" role="group" aria-label="Assistant" style={{ marginTop: 12, flexWrap: "wrap" }}>{CLIENTS.map(([k, l]) => <button key={k} type="button" aria-pressed={client === k} onClick={() => setClient(k)}>{l}</button>)}</div>
      {local && (client === "claude" || client === "chatgpt") && <p className="s-warn">This address is local. For {client === "claude" ? "Claude" : "ChatGPT"} in the cloud, use a public HTTPS MCP address. For local access, use Claude Code or Copilot in VS Code.</p>}
      <Steps c={client} url={url} />
      <p className="small muted" style={{ margin: "4px 0 0" }}>To test the connection, ask the assistant to call get_step. Permissions: <span className="mono">project:read</span> read, <span className="mono">project:propose</span> propose edits, <span className="mono">project:check</span> check the step.</p>
      <p className="k" style={{ marginTop: 16 }}>Granted permissions {live.length > 0 && <span className="badge ok">active {live.length}</span>}</p>
      {grants.length === 0 ? <p className="cnote" style={{ marginTop: 0 }}>Connected assistants appear here after you grant access.</p> : (
        <table className="t"><tbody>{grants.map((g) => (
          <tr key={g.id}><td><b>{g.clientName}</b><div className="small muted">{g.projectName}{b && g.projectId === b.project.id ? " • open" : ""}</div></td><td className="small">{g.scopes.join(", ")}</td><td>{g.revokedAt ? <span className="badge">revoked</span> : <button className="btn sm" disabled={!!busy} onClick={() => act.revokeGrant(g.id)}>Revoke</button>}</td></tr>
        ))}</tbody></table>
      )}
      <div className="row" style={{ marginTop: 8 }}><button className="linkish small" onClick={() => act.reloadGrants()}>Refresh</button></div>
    </>
  );
}

function Right({ onClose }: { onClose: () => void }) {
  const { b, act, busy } = useLive();
  const [tab, setTab] = useState<Tab>("step");
  const tabs: [Tab, string][] = [["step", "Step"], ["rules", "Rules"], ["docs", "Files"], ["versions", "Revisions"], ["submit", "Issuance"], ["listing", "Listing"], ["mcp", "Assistants"]];
  const step = b?.step;
  const idx = step ? STEPS.indexOf(step.step) : -1;
  const action = !step ? null
    : step.nextStep && step.step !== "verified_package" ? { t: `Continue to ${STEP_LABEL[step.nextStep]}`, go: () => act.advance() }
    : step.step === "run" ? { t: "Run assessment", go: () => act.startRun() }
    : step.step === "verified_package" ? { t: "Prepare package", go: () => act.preparePackage() }
    : step.step === "submitted" ? { t: "Accreditation and Master", go: () => setTab("submit") }
    : null;
  return (
    <aside className="s-right" id="live-state" aria-label="Methodology status" tabIndex={-1}>
      <div className="s-drawer-head"><b>Methodology status</b><button className="btn sm" onClick={onClose} aria-label="Close methodology status">Close ×</button></div>
      <div className="r-tabs" role="tablist" aria-label="Methodology details" onKeyDown={(e) => {
        const i = tabs.findIndex(([k]) => k === tab);
        const n = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i + tabs.length - 1) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
        if (n < 0) return;
        e.preventDefault(); setTab(tabs[n][0]); (e.currentTarget.children[n] as HTMLElement).focus();
      }}>{tabs.map(([k, l]) => <button key={k} id={`live-tab-${k}`} role="tab" aria-controls="live-tabpanel" tabIndex={tab === k ? 0 : -1} aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="r-body" id="live-tabpanel" role="tabpanel" aria-labelledby={`live-tab-${tab}`} tabIndex={0}>
        {!b ? <p className="cnote">There's no open method.</p> : tab === "step" ? (
          <>
            {step && <div className={`next ${action ? "on" : ""}`}><b>{STEP_LABEL[step.step]}</b><p className="small muted" style={{ margin: "4px 0 8px" }}>{b.project.template === "bloxchain" && step.step === "scenarios" ? "Confirm the expected outcomes for Based and Full Port to fix the revision." : STEP_QUESTION[step.step]}{step.reason ? ` What's wrong: ${stepReason(step.reason)}` : ""}</p>{action && <button className="btn sm primary" disabled={!!busy} onClick={action.go}>{action.t}</button>}</div>}
            <div>
              <p className="k">Methodology path</p>
              <ol className="lpath">{STEPS.map((s, i) => <li key={s} className={i < idx ? "done" : i === idx ? "cur" : ""}>{STEP_LABEL[s]}</li>)}</ol>
            </div>
            <CountersView />
            <div><p className="k">Runs</p><RunsList /></div>
          </>
        ) : tab === "rules" ? <RulesView /> : tab === "docs" ? <DocsPanel /> : tab === "versions" ? <VersionsPanel /> : tab === "submit" ? (
          <>
            {step && step.step !== "submitted" && step.step !== "verified_package" && <StepView check={step} />}
            <MasterView />
          </>
        ) : tab === "listing" ? <ListingPanel key={b.project.id} /> : <ConnectorPanel />}
      </div>
    </aside>
  );
}

// ---------- Page ----------

function Studio() {
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => { setPreview(new URLSearchParams(location.search).get("view") === "workflows"); }, []);
  const [access, setAccess] = useState(false);
  const { gate, offlineWhy, act, session } = useLive();
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (gate !== "ready") return;
    const panel = right && window.matchMedia("(max-width: 1240px)").matches ? shell.current?.querySelector<HTMLElement>(".s-right") : left && window.matchMedia("(max-width: 820px)").matches ? shell.current?.querySelector<HTMLElement>(".s-left") : null;
    if (!panel) return;
    const previous = document.activeElement as HTMLElement | null;
    const siblings = Array.from(shell.current?.children ?? []).filter((el) => el !== panel && !el.classList.contains("s-scrim")) as HTMLElement[];
    siblings.forEach((el) => { el.inert = true; });
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]')).filter((el) => el.getClientRects().length > 0);
    (controls()[0] ?? panel).focus();
    const close = () => { setLeft(false); setRight(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      if (e.key !== "Tab") return;
      const list = controls(), first = list[0] ?? panel, last = list.at(-1) ?? panel;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    const breakpoints = [window.matchMedia("(max-width: 1240px)"), window.matchMedia("(max-width: 820px)")];
    breakpoints.forEach((query) => query.addEventListener("change", close));
    return () => {
      siblings.forEach((el) => { el.inert = false; });
      panel.removeAttribute("role"); panel.removeAttribute("aria-modal");
      document.removeEventListener("keydown", key); breakpoints.forEach((query) => query.removeEventListener("change", close));
      if (previous?.isConnected) previous.focus();
    };
  }, [gate, left, right]);
  if (gate === "loading") return <div className="s-boot live-boot" lang="en" role="status"><span className="spin" aria-hidden="true" /><span>Loading Studio…</span></div>;
  if (gate === "signin" && !preview) return <SignIn onPreview={() => setPreview(true)} />;
  if (gate === "offline") return <Center><div lang="en"><h3>Studio is unavailable</h3><p className="muted">We couldn’t load Studio ({offlineWhy}). Try again in a moment.</p><button className="btn" onClick={() => act.boot()}>Try again</button></div></Center>;
  if (!editing || gate !== "ready") return <><WorkflowCabinet account={<><AdminLinks />{session?.method === "wallet" && <button className="linkish" onClick={() => setPassword(true)}>Set Studio password</button>}<LogoutButton /></>} onSignIn={() => setPreview(false)}
    onAccess={() => setAccess(true)} onManage={id => { void act.select(id); setEditing(true); }} />
    {password && session?.method === "wallet" && <StudioPassword setupFor={session.address} onClose={() => setPassword(false)} />}
    {access && gate === "ready" && <Application onClose={() => setAccess(false)} />}</>;
  return (
    <div ref={shell} className={`studio live-studio ${left ? "show-l" : ""} ${right ? "show-r" : ""}`}>
      <Left onBack={() => { setEditing(false); setLeft(false); setRight(false); }} onPick={() => setLeft(false)} onAccess={() => { setLeft(false); setAccess(true); }} />
      <Chat left={left} right={right} onLeft={() => { setLeft(!left); setRight(false); }} onRight={() => { setRight(!right); setLeft(false); }} />
      <Right onClose={() => setRight(false)} />
      {(left || right) && <div className="s-scrim" onClick={() => { setLeft(false); setRight(false); }} />}
      {access && <Application onClose={() => setAccess(false)} />}
    </div>
  );
}

export default function Page() {
  return <LiveProvider><Studio /></LiveProvider>;
}
