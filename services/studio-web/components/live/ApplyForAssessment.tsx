"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { api, ApiError, shortHex, type IntakeCard, type ProjectTemplate } from "@/lib/api";
import { ensureBase } from "@/lib/signin";
import { pickWallet, type Eip1193 } from "@/lib/wallet-bridge";
import { AX1_PROGRAMME } from "@/lib/publishedProgramme";

const errorText = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed.";
type Service = IntakeCard["services"][number]["name"];

export function ApplyForAssessment({ uid, address, title, onClose }: {
  uid: string; address: string; title: (template: ProjectTemplate) => string; onClose: () => void;
}) {
  const [target, setTarget] = useState<Awaited<ReturnType<typeof api.intake>> | null>(null);
  const [reload, setReload] = useState(0);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [agentId, setAgentId] = useState(""), [existingId, setExistingId] = useState("");
  const [name, setName] = useState(""), [description, setDescription] = useState("");
  const [service, setService] = useState<Service>("web"), [endpoint, setEndpoint] = useState("");
  const [digest, setDigest] = useState(""), [receipt, setReceipt] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState("");
  useEffect(() => {
    let active = true;
    api.intake(uid).then(result => {
      if (!active) return;
      setTarget(result);
      if (result.card.agentId || result.card.pending) {
        setMode("existing");
        setExistingId(result.card.agentId ?? "");
      }
    }).catch(e => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [uid, reload]);

  async function link(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy("Checking ownership…"); setError("");
    try { setAgentId((await api.checkIntakeCard(uid, existingId.trim())).agentId); }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(""); }
  }

  async function issue(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy("Preparing signature…"); setError("");
    const card = { name: name.trim(), description: description.trim(), services: [{ name: service, endpoint: endpoint.trim() }] };
    try {
      const provider = pickWallet(address, (window as Window & { ethereum?: Eip1193 }).ethereum ?? null);
      if (!provider) throw new Error("Connect the wallet used to sign in, or use a card it already owns.");
      const accounts = await provider.request({ method: "eth_requestAccounts" }) as string[];
      if (accounts[0]?.toLowerCase() !== address.toLowerCase()) throw new Error("Select the wallet used to sign in.");
      await ensureBase(provider);
      const { deadline, typedData } = await api.prepareIntakeCard(uid, card);
      setBusy("Waiting for wallet signature…");
      const signature = await provider.request({ method: "eth_signTypedData_v4", params: [address, JSON.stringify(typedData)] });
      if (typeof signature !== "string") throw new Error("The wallet did not return a signature.");
      setBusy("Registering on Base…");
      const issued = await api.issueIntakeCard(uid, card, deadline, signature);
      setExistingId(issued.agentId);
      setAgentId(issued.agentId);
    } catch (error) {
      if (error instanceof ApiError && ["card_exists", "card_pending"].includes(error.code)) setMode("existing");
      setError((error as { code?: unknown })?.code === 4001 ? "Signature declined. You can try again." : errorText(error));
    } finally { setBusy(""); }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy("Submitting application…"); setError("");
    try { setReceipt((await api.submitAgent(uid, name.trim(), digest.trim(), agentId)).id); }
    catch (error) { setError(errorText(error)); }
    finally { setBusy(""); }
  }

  const close = () => { if (!busy) onClose(); };
  return <Modal label="Apply for assessment" className="modal wc-apply" onClose={close}>
    <h2>Apply for assessment</h2>
    {target && <p>{target.assessmentVersion
      ? `${AX1_PROGRAMME.title} · Version ${target.assessmentVersion}`
      : `${title(target.template)} · Revision ${target.revision}`}</p>}
    {error && <p role="alert" className="s-warn">{error}</p>}
    {busy && <p role="status">{busy}</p>}
    {receipt ? <div className="wc-apply-step">
      <h3>Application received</h3>
      <p role="status">Reference <code>{receipt}</code></p>
      <a href={agentProfile(agentId)}>View ERC-8004 card</a>
    </div> : target ? <>
      <ol className="wc-apply-steps" aria-label="Application steps">
        <li aria-current={!agentId ? "step" : undefined}>1. ERC-8004 card</li>
        <li aria-current={agentId ? "step" : undefined}>2. Agent version</li>
      </ol>
      {agentId ? <form className="wc-form" onSubmit={submit}>
        <p>Ownership verified · <a href={agentProfile(agentId)} target="_blank" rel="noreferrer">Base agent #{agentId.split(":").at(-1)}</a></p>
        <label>Agent name<input className="ctl" required maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Manifest digest<input className="ctl mono" required pattern="0x[0-9a-fA-F]{64}" placeholder="0x…" value={digest} onChange={e => setDigest(e.target.value)} /></label>
        <div className="wc-actions">
          <button className="btn primary" disabled={!!busy}>Submit application</button>
          <button type="button" className="linkish" disabled={!!busy} onClick={() => { setMode("existing"); setAgentId(""); setError(""); }}>Change card</button>
        </div>
      </form> : <>
        <p>Card owner <code title={address}>{shortHex(address)}</code> · Base</p>
        <div className="wc-tabs" aria-label="Card options">
          <button type="button" aria-pressed={mode === "new"} disabled={!!busy || target.card.pending} onClick={() => { setMode("new"); setError(""); }}>Register a card</button>
          <button type="button" aria-pressed={mode === "existing"} disabled={!!busy} onClick={() => { setMode("existing"); setError(""); }}>Use existing card</button>
        </div>
        {target.card.pending && <p>The registration is unconfirmed. Enter the Agent ID if you already have it.</p>}
        {mode === "existing" ? <form className="wc-form" onSubmit={link}>
          <label>Agent ID or Base token number<input className="ctl mono" required maxLength={150} value={existingId} onChange={e => setExistingId(e.target.value)} /></label>
          <button className="btn primary" disabled={!!busy}>Verify card</button>
        </form> : <form className="wc-form" onSubmit={issue}>
          <label>Agent name<input className="ctl" required maxLength={64} value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Public description<textarea className="ctl" required rows={2} maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} /></label>
          <div className="wc-card-service">
            <label>Service type<select className="ctl" value={service} onChange={e => setService(e.target.value as Service)}><option value="web">Website</option><option>MCP</option><option>A2A</option></select></label>
            <label>Public service URL<input className="ctl" required type="url" maxLength={2048} placeholder="https://" value={endpoint} onChange={e => setEndpoint(e.target.value)} /></label>
          </div>
          <p>Your wallet signs the request. Licensr pays the Base network fee.</p>
          <button className="btn primary" disabled={!!busy}>Sign and register card</button>
        </form>}
      </>}
    </> : error ? <button className="linkish" onClick={() => { setError(""); setReload(n => n + 1); }}>Retry loading</button>
      : <p role="status">Loading assessment…</p>}
    <button type="button" className="btn sm wc-apply-close" disabled={!!busy} onClick={close}>Close</button>
  </Modal>;
}

export function agentProfile(agentId: string) {
  return `/agents/8453/${encodeURIComponent(agentId.split(":").at(-1)!)}`;
}
