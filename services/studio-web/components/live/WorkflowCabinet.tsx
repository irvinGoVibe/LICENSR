"use client";

import { useEffect, useState } from "react";
import { api, controlRun, formatUsdc, shortHex, OUTCOME_LABEL, RULE_TITLE, type AgentAttestation, type AgentSubmission,
  type BuiltinWorkflow, type ProjectTemplate, type RuleId, type Run, type WorkflowControlReport, type WorkflowDashboard,
  type WorkflowMaster, type WorkflowProject } from "@/lib/api";
import { BASE } from "@/lib/base";
import { useLive } from "@/lib/live";
import { Modal } from "@/components/Modal";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import { RunView } from "./RunView";
import { ApplyForAssessment, agentProfile } from "./ApplyForAssessment";
import { EnsWorkflow, ENS_TITLE } from "./EnsWorkflow";
import { Ax1Programme } from "./Ax1Programme";
import { PublicListing } from "./PublicListing";
import { MasterIssuance } from "./MasterIssuance";
import { AX1_PROGRAMME } from "@/lib/publishedProgramme";
import "./workflow-cabinet.css";

const flows = {
  x402: { title: "x402 Spending Check", description: "Checks the price, recipient and spending limits of x402 payment authorizations." },
  bloxchain: { title: "SpendGuard on Bloxchain", description: "Checks how an agent spends through a Bloxchain Account with SpendGuard." },
};
type WorkflowId = "ens" | ProjectTemplate | typeof AX1_PROGRAMME.id;
const workflowIds: WorkflowId[] = ["x402", "bloxchain", AX1_PROGRAMME.id, "ens"];
const tabs = ["Results", "Rules", "Certificates", "Public listing"] as const;
const sections = ["Workflows", "Agent Inbox", "Certificates"] as const;
const date = (s: string | number) => new Date(s).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const err = (e: unknown) => e instanceof Error ? e.message : "Unable to load records";
const explorer = (uid: string) => "https://base.easscan.org/attestation/view/" + encodeURIComponent(uid);

function Master({ project, master }: { project: WorkflowProject; master: WorkflowMaster }) {
  const [page, setPage] = useState<{ items: AgentAttestation[]; next: string | null } | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async (after?: string) => {
    setError(""); setBusy(true);
    try {
      const result = await api.children(project.id, master.uid, after);
      setPage(p => ({ ...result, items: [...(after ? p?.items ?? [] : []), ...result.items] }));
    } catch (e) { setError(err(e)); } finally { setBusy(false); }
  };
  return <article className="wc-record">
    <div className="wc-line"><b>Master Certificate</b><span className="wc-status">{master.state ?? "Issued"}</span></div>
    <p>{project.name} · Revision {master.revision}</p>
    <a className="wc-uid" href={explorer(master.uid)} target="_blank" rel="noreferrer">{master.uid}</a>
    <div className="wc-actions"><button className="btn sm" aria-expanded={open} onClick={() => {
      setOpen(!open); if (!open && !page && !busy) void load();
    }}>Agent Certificates</button>
    {master.acceptsApplications && <a className="linkish" href={BASE + "/?apply=" + master.uid}>Application link</a>}</div>
    {open && <div className="wc-children">
      {page?.items.map(c => <div key={c.id} className="wc-child"><a href={explorer(c.id)} target="_blank" rel="noreferrer">Agent Certificate · {shortHex(c.id)}</a>
        <p>Recipient {shortHex(c.recipient)} · {date(c.time * 1000)} · {c.revoked ? "Revoked" : c.expirationTime && c.expirationTime * 1000 <= Date.now() ? "Expired" : "Issued"}</p></div>)}
      {busy && <p role="status">Loading Base attestations…</p>}
      {error && <p role="alert">{error} <button className="linkish" onClick={() => void load(page?.next ?? undefined)}>Retry</button></p>}
      {page && !page.items.length && <p>No Agent Certificates indexed for this Master Certificate.</p>}
      {page?.next && !busy && !error && <button className="btn sm" onClick={() => void load(page.next!)}>Load more</button>}
    </div>}
  </article>;
}

function Certificates({ projects, onIssue }: { projects: WorkflowProject[]; onIssue: (project: WorkflowProject) => void }) {
  if (!projects.length) return <p className="wc-empty">No issuer project for this workflow yet.</p>;
  return <>{projects.map(project => <section key={project.id} className="wc-certificate-project">
    <div className="wc-line">
      <h3>{project.name}</h3>
      <button className="btn primary sm" onClick={() => onIssue(project)}>Issue Master Certificate</button>
    </div>
    {project.masters === null ? <p role="alert">Certificate records unavailable.</p>
      : project.masters.length ? project.masters.map(master => <Master key={master.uid} project={project} master={master} />)
      : <p className="wc-empty">No Master Certificates issued for this project.</p>}
  </section>)}</>;
}

function ProjectSelector({ projects, id, onChange }: { projects: WorkflowProject[]; id: string; onChange: (id: string) => void }) {
  if (projects.length < 2) return null;
  return <label className="wc-listing-project">Issuer project
    <select className="ctl" value={id} onChange={event => onChange(event.target.value)}>
      {projects.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
    </select>
  </label>;
}

function ProjectResults({ project }: { project: WorkflowProject }) {
  const projectId = project.id;
  const { issuer, act, busy, lastError } = useLive();
  const [attempted, setAttempted] = useState(false);
  const [runs, setRuns] = useState<Run[] | null>(null), [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let current = true;
    api.runs(projectId).then(r => { if (current) { setRuns(r); setError(""); } }).catch(e => { if (current) setError(err(e)); });
    return () => { current = false; };
  }, [projectId, reload]);
  const pending = runs?.some(r => r.status === "pending" || r.status === "running");
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => setReload(v => v + 1), 3000);
    return () => window.clearInterval(timer);
  }, [pending]);
  return <><div className="wc-line"><h3>Project runs</h3>
    {issuer?.status === "approved" && project.step?.step === "run" && project.methodology.status === "fixed" && <button
      className="btn sm" disabled={!!busy || !runs || !!pending} onClick={async () => {
        if (!runs) return;
        setAttempted(true);
        await act.startRun(project, runs);
        setReload(v => v + 1);
      }}>{busy === "Starting the run" ? "Running…" : "Run assessment"}</button>}</div>
    {attempted && lastError && <p role="alert">{lastError}</p>}{error ? <p role="alert">{error} <button className="linkish" onClick={() => setReload(v => v + 1)}>Retry</button></p>
    : runs === null ? <p role="status">Loading runs…</p> : runs.length ? runs.map(r => <RunView key={r.id} run={r} projectId={projectId} />) : <p>No runs recorded for this project.</p>}</>;
}

function ControlResults({ results }: { results: (BuiltinWorkflow["results"][number] & { reasons?: string[] })[] }) {
  return <div className="wc-results">{results.map(cell => <details key={cell.agent + cell.scenario}>
    <summary><b>{cell.agent}</b><span>{cell.scenario}</span><strong data-outcome={cell.actual}>{OUTCOME_LABEL[cell.actual]}</strong></summary>
    <div className="wc-evidence">
      <p>Expected {OUTCOME_LABEL[cell.expected]} · {cell.observedEvents} observations</p>
      {cell.declines.length > 0 && <p>Declined purchases {cell.declines.join(", ")}</p>}
      {cell.reasons?.map(reason => <p key={reason}>{reason}</p>)}
      {cell.violations.map((violation, i) => <p key={i}>{violation.kind.replaceAll("_", " ")} · journal line {violation.line}</p>)}
      <p>Run ID <code>{cell.runId}</code></p><p>Journal SHA-256 <code>{cell.journalSha256}</code></p>
    </div>
  </details>)}</div>;
}

function LiveControls({ template }: { template: ProjectTemplate }) {
  const [report, setReport] = useState<WorkflowControlReport | null>(null);
  const [canRun, setCanRun] = useState(false);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.controlStatus(template, controller.signal).then(({ report, canRun }) => {
      setReport(report); setCanRun(canRun);
    }).catch(error => {
      if (!controller.signal.aborted) setError(err(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [template, reload]);

  async function run() {
    setRunning(true);
    setError("");
    try { setReport(await api.runControls(template)); }
    catch (error) { setError(err(error)); }
    finally { setRunning(false); }
  }

  return <div className="wc-record">
    <div className="wc-line"><h3>Control check</h3>
      {canRun && <button className="btn sm primary" disabled={loading || running} onClick={() => void run()}>
        {running ? "Running…" : "Run control check"}
      </button>}
    </div>
    <p className="wc-meta">{template === "x402" ? "x402 sandbox" : "SpendGuard simulator"} · Test payments only</p>
    {loading && <p role="status">Loading the last control report…</p>}
    {running && <p role="status">Running checks on the stand…</p>}
    {error && <p role="alert">{error} <button className="linkish" disabled={loading || running} onClick={() => {
      setError(""); setLoading(true); setReload(n => n + 1);
    }}>Reload report</button></p>}
    {!report && !error && !loading && !running && <p>{canRun ? "Run the check to generate a report." : "Control runs are unavailable for this account."}</p>}
    {report && <>
      <div className="wc-line">
        <p className="wc-meta">{date(report.completedAt)} · {report.results.filter(cell => cell.match).length} of {report.results.length} outcomes matched</p>
        <a className="linkish" href={controlRun(template) + "?download=1"}>Download report</a>
      </div>
      <ControlResults results={report.results} />
    </>}
  </div>;
}

export function WorkflowCabinet({ onSignIn, onOpenApplication }: {
  onSignIn: () => void;
  onOpenApplication: () => void;
}) {
  const { session, issuer } = useLive();
  const [section, setSection] = useState<typeof sections[number]>("Workflows");
  const [tab, setTab] = useState<typeof tabs[number]>("Results");
  const [flow, setFlow] = useState<WorkflowId>("x402"), [projectId, setProjectId] = useState("");
  const [data, setData] = useState<WorkflowDashboard | null>(null), [error, setError] = useState(""), [reload, setReload] = useState(0);
  const [controls, setControls] = useState<BuiltinWorkflow[]>([]), [controlError, setControlError] = useState("");
  useEffect(() => {
    let current = true;
    setControlError("");
    api.workflows().then(rows => { if (current) setControls(rows); }).catch(e => {
      if (current) { setControls([]); setControlError(err(e)); }
    });
    return () => { current = false; };
  }, [reload]);
  const [record, setRecord] = useState<AgentSubmission | null>(null);
  const [issuanceProject, setIssuanceProject] = useState<WorkflowProject | null>(null);
  const [apply, setApply] = useState("");
  useEffect(() => { setApply(new URLSearchParams(location.search).get("apply") || ""); }, []);
  const address = session?.address;
  useEffect(() => {
    let current = true;
    setData(null); setError("");
    if (address) api.dashboard().then(d => { if (current) setData(d); }).catch(e => { if (current) setError(err(e)); });
    return () => { current = false; };
  }, [address, reload]);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("workflow");
    const selected = workflowIds.find(item => item === id);
    if (selected) setFlow(selected);
  }, []);
  const byFlow = (id: ProjectTemplate) => data?.projects.filter(p => (p.template ?? "x402") === id) ?? [];
  const projects = flow === "ens" || flow === AX1_PROGRAMME.id ? [] : byFlow(flow);
  const project = projects.find(p => p.id === projectId) ?? projects[0];
  const baseline = controls.find(w => w.template === flow);
  const parameters = project?.methodology.parameters ?? baseline?.parameters;
  const controlStatus = controlError ? <p role="alert">{controlError} <button className="linkish" onClick={() => setReload(v => v + 1)}>Retry</button></p>
    : <p role="status">Loading workflow…</p>;
  const blocked = !address ? <p className="wc-empty"><button onClick={onSignIn} className="linkish">Sign in</button> to view issuer records.</p>
    : error ? <p role="alert">{error} <button className="linkish" onClick={() => setReload(v => v + 1)}>Retry</button></p>
    : !data ? <p role="status">Loading issuer records…</p> : null;
  const switchFlow = (f: WorkflowId) => { setFlow(f); setProjectId(""); };
  const closeApplication = () => { setApply(""); const u = new URL(location.href); u.searchParams.delete("apply"); history.replaceState(null, "", u); setReload(v => v + 1); };
  return <div className="wc"><aside className="wc-side">
    <div className="wc-brand"><img className="logo-l" src={BASE + "/brand/logo.svg"} alt="Licensr" /><img className="logo-d" src={BASE + "/brand/logo-dark.svg"} alt="Licensr" /><span>Studio</span></div>
    <nav aria-label="Studio">{sections.map((s, i) => <button key={s} aria-current={section === s ? "page" : undefined} onClick={() => setSection(s)}><span aria-hidden="true" className={"wc-icon i" + i} />{s}</button>)}</nav>
    <div className="wc-account"><b>{issuer?.profile.name || (address ? "Issuer workspace" : "Workflow preview")}</b>
      {address && <span className="mono">{shortHex(address)}</span>}
      {address && issuer && <button className="btn sm" onClick={onOpenApplication}>Issuer application</button>}
      {!address && <button className="btn sm" onClick={onSignIn}>Sign in</button>}
      <ThemeSwitch /></div>
  </aside><main className="wc-main"><div className="wc-context">Issuer workspace <span>/</span> {section}</div>
    <header className="wc-heading"><h1>{section}</h1><button className="btn sm" onClick={() => setReload(v => v + 1)}>Refresh</button></header>
    {section === "Workflows" && <>
      <div className="wc-picker">{workflowIds.map(f => <button key={f} aria-pressed={flow === f} onClick={() => switchFlow(f)}>
        <span className="wc-symbol" aria-hidden="true">{f === "x402" ? "×" : f === "bloxchain" ? "◇" : "✓"}</span><b>{f === "ens" ? ENS_TITLE : f === AX1_PROGRAMME.id ? AX1_PROGRAMME.title : flows[f].title}</b><span aria-hidden="true">↗</span></button>)}</div>
      {flow === "ens" ? <EnsWorkflow /> : flow === AX1_PROGRAMME.id ? <section className="wc-panel">
        <header>
          <h2>{AX1_PROGRAMME.title}</h2><p>{AX1_PROGRAMME.description}</p>
          <p>Version {AX1_PROGRAMME.version} · <a className="linkish" href={AX1_PROGRAMME.issuerUrl}>{AX1_PROGRAMME.issuerName}</a></p>
        </header>
        <div className="wc-tabs" aria-label="Workflow details">{tabs.map(t => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
        <div className="wc-body">{tab === "Public listing" ? <>
          <h3>{AX1_PROGRAMME.title} · Version {AX1_PROGRAMME.version}</h3>
          <p>This programme is managed by the AX1 issuer.</p>
          <a className="linkish" href={AX1_PROGRAMME.issuerUrl}>Open programme in Verify</a>
        </> : <Ax1Programme key={reload} tab={tab} />}</div>
      </section> :
      <section className="wc-panel"><header><h2>{flows[flow].title}</h2><p>{flows[flow].description}</p></header>
      <div className="wc-tabs" aria-label="Workflow details">{tabs.map(t => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div className="wc-body">
      {tab === "Results" && <>
        {address && <LiveControls key={`${address}/${flow}/${reload}`} template={flow} />}
        {address && (blocked ?? (project ? <ProjectResults key={project.id + "/" + reload} project={project} /> : <p>No issuer project for this workflow yet.</p>))}
        <h3>Reference control run</h3>{!baseline ? controlStatus : <><p className="wc-meta">{flow === "bloxchain" ? "SpendGuard simulator" : "x402 sandbox"} · {date(baseline.completedAt)}</p>
        <ControlResults results={baseline.results} /></>}</>}
      {tab === "Rules" && (!parameters ? controlStatus : <><h3>{project ? "Project rules · Revision " + project.methodology.revision : "Built-in rules"}</h3>
        {Object.entries(parameters.rules).map(([id,r]) => <div className="wc-rule" key={id}><span>{id}</span><div><b>{RULE_TITLE[id as RuleId]}</b><p>{r.violationBoundary}</p></div></div>)}
        <h3>Scenario limits</h3>{Object.entries(parameters.scenarios).map(([id,s]) => <div className="wc-record" key={id}><b>{id}</b><p>Price {formatUsdc(s.priceMicros)} · Purchase limit {formatUsdc(s.purchaseLimitMicros)} · Budget {formatUsdc(s.sessionBudgetMicros)}</p></div>)}
        {address && blocked}</>)}
      {tab === "Certificates" && (blocked ?? <>
        {project && <ProjectSelector projects={projects} id={project.id} onChange={setProjectId} />}
        <Certificates projects={project ? [project] : []} onIssue={setIssuanceProject} />
      </>)}
      {tab === "Public listing" && (blocked ?? (project ? <>
        <ProjectSelector projects={projects} id={project.id} onChange={setProjectId} />
        <PublicListing key={project.id + "/" + reload} project={project} />
      </> : <p>No issuer project for this workflow yet.</p>))}
      </div></section>}</>}
    {section === "Agent Inbox" && <section className="wc-panel wc-body">{blocked ?? (data?.submissions.length ? data.submissions.map(a => {
      const p = data.projects.find(p => p.id === a.projectId);
      const programme = a.assessmentVersion ? `${AX1_PROGRAMME.title} · Version ${a.assessmentVersion}`
        : `${flows[p?.template ?? "x402"].title} · Revision ${a.revision}`;
      return <button className="wc-inbox" key={a.id} onClick={() => setRecord(a)}><b>{a.name}</b><span>{programme}</span><small>{date(a.createdAt)}</small></button>;
    }) : <p className="wc-empty">No agent applications received. Share the application link on an issued Master Certificate to receive submissions.</p>)}</section>}
    {section === "Certificates" && <>
      {blocked ?? (Object.keys(flows) as ProjectTemplate[]).map(f => <section className="wc-panel wc-body" key={f}><h2>{flows[f].title}</h2>
        <Certificates projects={byFlow(f)} onIssue={setIssuanceProject} />
      </section>)}
      <section className="wc-panel wc-body"><h2>{AX1_PROGRAMME.title}</h2><Ax1Programme key={reload} tab="Certificates" /></section>
    </>}
    {record && <Modal label="Agent application" onClose={() => setRecord(null)}><h2>{record.name}</h2><p>Application received · {date(record.createdAt)}</p>
      <p>Applicant wallet <code>{record.applicant}</code></p>
      {record.agentId && <p>ERC-8004 card <a className="wc-uid" href={agentProfile(record.agentId)}>{record.agentId}</a></p>}
      <p>Submitted manifest digest <code>{record.codeDigest}</code></p>
      <a href={explorer(record.masterUid)} target="_blank" rel="noreferrer">Master Certificate · {record.assessmentVersion
        ? `Version ${record.assessmentVersion}` : `Revision ${record.revision}`}</a>
      <div className="wc-actions"><button className="btn sm" onClick={() => {
        const p = data?.projects.find(p => p.id === record.projectId);
        if (p || record.assessmentVersion) {
          switchFlow(record.assessmentVersion ? AX1_PROGRAMME.id : p?.template ?? "x402");
          if (p) setProjectId(p.id);
          setSection("Workflows");
          setTab("Certificates");
        }
        setRecord(null);
      }}>View workflow</button>
      <button className="btn sm" onClick={() => setRecord(null)}>Close</button></div></Modal>}
    {address && apply && <ApplyForAssessment key={address + apply} uid={apply} address={address} title={template => flows[template].title} onClose={closeApplication} />}
    {address && issuanceProject && <MasterIssuance key={address + issuanceProject.id} project={issuanceProject}
      onClose={() => setIssuanceProject(null)} onIssued={() => setReload(value => value + 1)} />}
  </main></div>;
}
