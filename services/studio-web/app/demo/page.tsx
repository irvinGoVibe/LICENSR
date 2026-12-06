"use client";

import { BASE } from "@/lib/base";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { Copy } from "@/components/Shell";
import { Modal } from "@/components/Modal";
import { AgentCard, CardView, CompareView, DocsView, RulesTable } from "@/components/studio/Cards";
import {
  CERT_STATUS, STAGE_LABEL, allMethods, nextStep, packStage, short, todos, workingStage,
  type Certificant, type MsgFrom,
} from "@/lib/model";

const WHO: Record<MsgFrom, string> = { me: "You", ai: "Studio Assistant", mcp: "Claude on MCP", licensr: "Licensr", stand: "Test stand", agent: "Certificate" };

function certMark(c: Certificant) {
  if (c.status === "passed") return "turn";
  if (c.status === "running" || c.status === "issuing") return "run";
  if (c.status === "issued") return "live";
  return "";
}

// ---------- Theme ----------

// ---------- 1. Left ----------

function McpModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal label="Connect an assistant" onClose={onClose}>
      <h3>Connect an assistant<span className="dot">.</span></h3>
      <p className="small muted" style={{ margin: "0 0 12px" }}>Connect Claude or ChatGPT to work on the methodology. Assistant activity appears in this chat.</p>
      <ol className="small" style={{ margin: "0 0 12px", paddingLeft: 18, display: "grid", gap: 6 }}>
        <li>In Claude, open Settings → Connectors → Add custom connector.</li>
        <li>Use this server URL: <span className="mono">https://mcp.licensr.xyz</span> <Copy text="https://mcp.licensr.xyz" /></li>
        <li>Claude opens the Licensr consent page. Sign in with your wallet and select the methodology.</li>
      </ol>
      <p className="small muted" style={{ margin: 0 }}>The assistant can propose changes. Review and confirm them in Studio.</p>
      <div className="row" style={{ marginTop: 16, justifyContent: "flex-end" }}><button className="btn" onClick={onClose}>Close</button></div>
    </Modal>
  );
}

function Left({ onPick }: { onPick: () => void }) {
  const { state, act } = useStore();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [mcp, setMcp] = useState(false);
  const items = todos(state);
  const methods = allMethods(state);
  const go = (m: string, v: number, agent?: string) => { act.switchMethod(m, v, agent); onPick(); };

  return (
    <aside className="s-left" aria-label="Methodologies and agents">
      <div className="s-brand"><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="" /><span>Studio</span></div>
      <div className="s-scroll">
        <div className="sh"><span>Needs your attention</span>{items.length > 0 && <span className="cnt">{items.length}</span>}</div>
        {items.length === 0 ? <p className="none">No action needed.</p> : items.map((i) => (
          <button key={i.id} type="button" className="it" onClick={() => go(i.m, i.v, i.agent)}><span className="mk turn" /><span className="t">{i.title} <small>{i.detail}</small></span></button>
        ))}

        <div className="sh"><span>My methodologies</span><small>{methods.length}</small></div>
        {methods.map((p) => {
          const active = p.id === state.methodId;
          const st = packStage(p);
          return (
            <div key={p.id} className="meth">
              <button type="button" className="it m" onClick={() => go(p.id, p.versionN)}>{p.title}</button>
              <button type="button" className={`it v ${active && state.viewV === p.versionN ? "on" : ""}`} aria-current={active && state.viewV === p.versionN} onClick={() => go(p.id, p.versionN)}>
                <span className={`mk ${st === "live" ? "live" : "run"}`} /><span className="t">v{p.versionN} <small>{STAGE_LABEL[st]}</small></span>
              </button>
              {[...p.released].reverse().map((r) => (
                <button key={r.n} type="button" className={`it v ${active && state.viewV === r.n ? "on" : ""}`} aria-current={active && state.viewV === r.n} onClick={() => go(p.id, r.n)}>
                  <span className={`mk ${r.status === "live" ? "live" : ""}`} /><span className="t">v{r.n} <small>{r.status === "live" ? "Intake open" : "Closed"} · {state.certificants.filter((c) => c.methodId === p.id && c.methodV === r.n && c.status === "issued").length} Cert.</small></span>
                </button>
              ))}
              {active && p.master.status === "confirmed" && <button type="button" className="it add" onClick={() => { act.send("new version"); onPick(); }}>+ new version</button>}
            </div>
          );
        })}
        {adding ? (
          <form className="newm" onSubmit={(e) => { e.preventDefault(); if (title.trim()) { act.newMethod(title); setTitle(""); setAdding(false); onPick(); } }}>
            <input className="ctl" autoFocus placeholder="Methodology name" aria-label="Methodology name" value={title} onChange={(e) => setTitle(e.target.value)} />
            <div className="row" style={{ marginTop: 6 }}><button className="btn sm primary" type="submit" disabled={!title.trim()}>Create from template</button><button className="btn sm" type="button" onClick={() => setAdding(false)}>Cancel</button></div>
          </form>
        ) : <button type="button" className="it add" style={{ paddingLeft: 8 }} onClick={() => setAdding(true)}>+ new methodology</button>}

        <div className="sh"><span>Agents</span><small>{state.certificants.length}</small></div>
        {state.certificants.length === 0 ? <p className="none">Agents appear here once intake opens.</p> : state.certificants.map((c) => {
          const mt = methods.find((m) => m.id === c.methodId)?.title ?? "";
          return (
            <button key={c.id} type="button" className={`it ${state.viewAgent === c.id ? "on" : ""}`} onClick={() => go(c.methodId, c.methodV, c.id)}>
              <span className={`mk ${certMark(c)}`} /><span className="t">{c.agentName} <small>{mt.split(" ")[0].toLowerCase()} v{c.methodV} · {CERT_STATUS[c.status].t.replace(" · Action needed", "")}</small></span>
            </button>
          );
        })}
      </div>
      <div className="s-foot">
        {state.mcp.length ? state.mcp.map((m) => (
          <div key={m.id} className="row"><span className="mk live" /> <span>{m.name} MCP <small className="muted">{m.lastCall}</small></span><span className="spacer" /><button className="linkish small" onClick={() => act.mcpRevoke(m.id)}>Disconnect</button></div>
        )) : <button className="linkish" onClick={() => setMcp(true)}><span className="mk" /> Connect Claude or ChatGPT</button>}
        <span className="mono small muted">{short(state.wallet.address ?? "", 6, 4)} · Base mainnet</span>
      </div>
      {mcp && <McpModal onClose={() => setMcp(false)} />}
    </aside>
  );
}

// ---------- 2. Chat ----------

function Chat({ onLeft, onRight }: { onLeft: () => void; onRight: () => void }) {
  const { state, act, saveFailed } = useStore();
  const [text, setText] = useState("");
  const [src, setSrc] = useState<"all" | "here" | "mcp">("all");
  const end = useRef<HTMLDivElement>(null);
  const v = state.viewV;
  const working = v === state.versionN;
  const stage = working ? STAGE_LABEL[workingStage(state)] : state.released.find((r) => r.n === v)?.status === "live" ? "Intake open" : "Closed";
  const all = state.chat.filter((m) => m.m === state.methodId && m.v === v);
  const msgs = all.filter((m) => src === "all" || (src === "mcp" ? m.from === "mcp" : m.from !== "mcp"));
  const step = nextStep(state);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [all.length]);

  const chips = [
    ...(step.cmd ? [step.cmd] : []),
    ...(working ? ["run assessment", "prepare package", "open intake", "invite link"] : ["invite link", "applications"]),
    "new version", "rules",
  ].filter((c, i, a) => a.indexOf(c) === i).slice(0, 6);
  const send = (t: string) => { const x = t.trim(); if (!x) return; act.send(x); setText(""); };

  return (
    <main className="s-center">
      <header className="s-ctx">
        <button type="button" className="s-tgl l" aria-label="Methodologies and agents" onClick={onLeft}>☰</button>
        <b>{state.methodTitle} · v{v}</b>
        <span className={`badge ${working && stage !== "Intake open" ? "turn" : stage === "Intake open" ? "ok" : ""}`}>{stage}</span>
        <span className="small muted hide-s">{working ? `Revision ${state.draft.version}` : "Released · rules fixed"}</span>
        <span className="spacer" />
        <span className="theme" role="group" aria-label="Source of communications">
          {([["all", "Everyone"], ["here", "Here"], ["mcp", "Claude on MCP"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={src === k} onClick={() => setSrc(k)}>{l}</button>)}
        </span>
        <span className="hide-s"><ThemeSwitch /></span>
        <button type="button" className="s-tgl r" aria-label="Version status" onClick={onRight}>▥</button>
      </header>

      <div className="s-thread" aria-live="polite">
        {saveFailed && <p className="s-warn" role="alert">The browser could not save your changes. Free up storage or open Studio in a regular browser window before reloading.</p>}
        {msgs.length === 0 && (
          <div className="s-empty">
            <h3>{state.methodTitle}, v{v}<span className="dot">.</span></h3>
            <p className="muted">{src === "mcp" ? "No MCP assistant activity yet." : "Enter a command to work on the methodology. Changes that affect outcomes require confirmation."}</p>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={`s-msg ${m.from === "me" ? "me" : "them"} from-${m.from}`}>
            {m.from !== "me" && <div className="who">{m.from === "mcp" ? <span className="badge">Claude on MCP</span> : WHO[m.from]} <span className="muted">{m.at}</span></div>}
            <div className="bubble">{m.text}<CardView msg={m} /></div>
          </div>
        ))}
        <div ref={end} />
      </div>

      <div className="s-input">
        <div className="chips">{chips.map((c) => <button key={c} type="button" className={`chip ${c === step.cmd ? "next" : ""}`} onClick={() => send(c)}>{c}</button>)}</div>
        <form className="box" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <textarea rows={1} value={text} aria-label="Message" placeholder={working ? "Enter a command…" : `v${v} released. Ask about agents or request an invite link.`}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} />
          <button type="submit" className="send" aria-label="Send" disabled={!text.trim()}>↑</button>
        </form>
      </div>
    </main>
  );
}

// ---------- 3. Right ----------

type Tab = "version" | "rules" | "docs" | "agents" | "log";

function Right() {
  const { state, act } = useStore();
  const [tab, setTab] = useState<Tab>("version");
  const v = state.viewV;
  const working = v === state.versionN;
  const rel = state.released.find((r) => r.n === v);
  const step = nextStep(state);
  const agents = state.certificants.filter((c) => c.methodId === state.methodId && c.methodV === v);
  const agent = state.certificants.find((c) => c.id === state.viewAgent);

  if (agent) {
    return (
      <aside className="s-right" aria-label="Agent">
        <div className="r-head"><button className="linkish small" onClick={() => act.openAgent(null)}>← To Version V{v}</button></div>
        <div className="r-body">
          <AgentCard id={agent.id} compact />
          <div>
            <p className="k">Application status</p>
            <ol className="track">
              <li className="done">Application submitted<span className="when">{agent.createdAt} · {agent.via === "invite" ? "via invitation" : "via sandbox"}</span></li>
              <li className={agent.status === "running" ? "now" : "done"}>Assessment on the test stand</li>
              <li className={agent.status === "passed" ? "now" : agent.status === "running" ? "" : "done"}>Report<span className="when">{agent.status === "running" ? "" : CERT_STATUS[agent.status === "issued" || agent.status === "issuing" ? "passed" : agent.status].t.replace(" · Action needed", "")}</span></li>
              <li className={agent.status === "issued" ? "done" : agent.status === "issuing" ? "now" : ""}>Agent Certificate</li>
            </ol>
          </div>
          <dl className="kv" style={{ gridTemplateColumns: "90px 1fr" }}>
            <dt>Manifest hash</dt><dd className="mono">{short(agent.manifestHash)}</dd>
            <dt>Consent</dt><dd>{agent.consent ? "Granted" : "None"}</dd>
          </dl>
        </div>
      </aside>
    );
  }

  const path = ["draft", "check", "submitted", "accredited", "master", "live"];
  const stage = workingStage(state);
  const pos = path.indexOf(stage === "closed" ? "live" : stage);
  const cls = (i: number) => (!working ? "done" : i < pos || (stage === "live" && i === pos) ? "done" : i === pos ? "now" : "");

  return (
    <aside className="s-right" aria-label="Version status">
      <div className="r-tabs" role="tablist">
        {([["version", "Version"], ["rules", "Rules"], ["docs", "Documents"], ["agents", `Agents ${agents.length}`], ["log", "Journal"]] as [Tab, string][]).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="r-body">
        {tab === "version" && (
          <>
            {step.title && (
              <div className={step.turn === "you" ? "next on" : "next"}>
                <b>{step.title}</b>
                <p className="small muted" style={{ margin: "4px 0 10px" }}>{step.detail}</p>
                {step.cmd && <button className="btn sm primary" onClick={() => act.send(step.cmd!)}>{step.cmd[0].toUpperCase() + step.cmd.slice(1)}</button>}
                {step.agent && <button className="btn sm primary" onClick={() => act.openAgent(step.agent!)}>Open the report</button>}
              </div>
            )}
            <div>
              <p className="k">Version progress</p>
              <ol className="track">
                {["Rules and control pair", "Run: all cells matched", "Submit to Licensr", "Accreditation", "Master Certificate", "Agent intake"].map((t, i) => <li key={t} className={cls(i)}>{t}</li>)}
              </ol>
            </div>
            {rel && <dl className="kv" style={{ gridTemplateColumns: "100px 1fr" }}><dt>Master</dt><dd className="mono">{short(rel.masterUid)}</dd><dt>Package</dt><dd className="mono">{short(rel.digest)}</dd><dt>Run</dt><dd>{rel.runSummary}</dd></dl>}
            {working && <p className="small muted" style={{ margin: 0 }}>Assessment quota: {state.quota.total - state.quota.spent} of {state.quota.total} cells remaining.</p>}
          </>
        )}
        {tab === "rules" && <><RulesTable v={v} /><div><p className="k">Differences from the previous version</p><CompareView v={v} /></div>{working && <p className="small muted" style={{ margin: 0 }}>Change the rules in the chat: “R3 threshold 8”, “Pair R2b”, “Price 0.02”.</p>}</>}
        {tab === "docs" && <DocsView v={state.viewV} />}
        {tab === "agents" && (agents.length === 0 ? <p className="small muted">No applications for v{v}.</p> : (
          <table className="t"><tbody>{agents.map((c) => <tr key={c.id}><td><button className="linkish" onClick={() => act.openAgent(c.id)}><b>{c.agentName}</b></button><br /><span className="small muted">{c.agentId}</span></td><td><span className={`badge ${CERT_STATUS[c.status].cls}`}>{CERT_STATUS[c.status].t}</span></td></tr>)}</tbody></table>
        ))}
        {tab === "log" && (state.feed.length === 0 ? <p className="small muted">No events yet.</p> : state.feed.map((f, i) => <div key={i} className="ev"><span className="mono muted">{f.at}</span><span>{f.text} <span className="muted">· {f.who}</span></span></div>))}
      </div>
    </aside>
  );
}

// ---------- Page ----------

export default function Studio() {
  const { state, ready } = useStore();
  const router = useRouter();
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!state.wallet.signedIn) router.replace("/demo/login");
  }, [ready, state.wallet.signedIn, router]);

  if (!ready || !state.wallet.signedIn) return <div className="s-boot"><span className="spin" /></div>;
  if (state.application.status !== "approved") {
    return (
      <div className="locked">
        <h3>Studio opens after application approval</h3>
        <p>You can view your application while Licensr reviews it.</p>
        <Link className="btn primary" href="/demo/application">View application</Link>
      </div>
    );
  }
  return (
    <div className={`studio ${left ? "show-l" : ""} ${right ? "show-r" : ""}`}>
      <Left onPick={() => setLeft(false)} />
      <Chat onLeft={() => { setLeft(!left); setRight(false); }} onRight={() => { setRight(!right); setLeft(false); }} />
      <Right />
      {(left || right) && <div className="s-scrim" onClick={() => { setLeft(false); setRight(false); }} />}
    </div>
  );
}
