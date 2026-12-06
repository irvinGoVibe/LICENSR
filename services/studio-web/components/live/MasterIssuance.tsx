"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { api, ApiError, errorText, type Listing, type MasterPrepared, type MasterScreen, type WorkflowProject } from "@/lib/api";
import { BASE_CHAIN, ensureBase } from "@/lib/signin";
import { pickWallet, type Eip1193 } from "@/lib/wallet-bridge";

const MASTER_TERM_SECONDS = 365 * 86400;
const utcInput = (timestamp: number) => new Date(timestamp * 1000).toISOString().slice(0, 16);
const defaultExpiry = (screen: MasterScreen) => {
  const yearFromNow = Math.floor(Date.now() / 1000) + MASTER_TERM_SECONDS;
  return utcInput(Math.min(screen.accreditation?.expiresAt || yearFromNow, yearFromNow));
};

function preparedMatches(prepared: MasterPrepared, screen: MasterScreen, expiresAt: number) {
  const typed = prepared.typedData as {
    domain?: { chainId?: number };
    message?: { attester?: string; refUID?: string; expirationTime?: string };
  } | null;
  const { fields } = prepared;
  const accreditationUid = screen.accreditation?.uid;
  const criteria = screen.criteria ?? [];
  const preparedCriteria = fields.criteria;
  return !!accreditationUid && prepared.digest === screen.digest && prepared.issuer.toLowerCase() === screen.issuer.toLowerCase() &&
    prepared.chainId === 8453 && fields.accreditationUid === accreditationUid && fields.assessmentHash === screen.assessmentHash &&
    fields.assessmentId === screen.assessmentId && fields.assessmentVersion === screen.assessmentVersion &&
    fields.scope === screen.scope && fields.expiresAt === expiresAt &&
    Array.isArray(preparedCriteria) && preparedCriteria.length === criteria.length && criteria.every((item, index) => {
      const preparedItem = preparedCriteria[index];
      return preparedItem?.key === item.key && preparedItem.title === item.title && preparedItem.min === item.min && preparedItem.max === item.max;
    }) &&
    typed?.domain?.chainId === 8453 && typed.message?.attester?.toLowerCase() === screen.issuer.toLowerCase() &&
    typed.message.refUID === accreditationUid && String(typed.message.expirationTime) === String(expiresAt);
}

function issuanceError(error: unknown) {
  if ((error as { code?: unknown } | null)?.code === "wrong_chain") return "Switch your wallet to Base mainnet.";
  return errorText(error);
}

export function MasterIssuance({ project, onClose, onIssued }: {
  project: WorkflowProject;
  onClose: () => void;
  onIssued: () => void;
}) {
  const [model, setModel] = useState<{ listing: Listing; screen: MasterScreen } | null>(null);
  const [expires, setExpires] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState("");
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const locked = useRef(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const listing = await api.listing(project.id);
        const screen = await api.masterScreen(project.id, listing.publishedDigest ?? undefined);
        if (!active) return;
        setModel({ listing, screen });
        setExpires(defaultExpiry(screen));
      } catch (error) {
        if (active) setError(issuanceError(error));
      }
    }
    void load();
    return () => { active = false; };
  }, [loadAttempt, project.id]);

  const screen = model?.screen;
  const selected = model?.listing.versions.find(version => version.digest === screen?.digest);
  const issued = screen?.issue?.status === "issued" ? screen.issue : null;
  const pending = screen?.issue?.status === "submitting" || screen?.issue?.status === "needs_reconciliation";

  function update(view: MasterScreen) {
    setModel(current => current && { ...current, screen: view });
    setNeedsRefresh(false);
    if (view.issue?.status === "issued") onIssued();
  }

  async function run(message: string, action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(message);
    setError("");
    setFeedback("");
    try { await action(); }
    catch (error) { setError(issuanceError(error)); }
    finally { locked.current = false; setBusy(""); }
  }

  async function select(digest: string) {
    await run("Loading assessment version…", async () => {
      const view = await api.masterScreen(project.id, digest);
      setModel(current => current && { ...current, screen: view });
      setExpires(defaultExpiry(view));
      setNeedsRefresh(false);
    });
  }

  async function sign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!screen?.ready || !screen.digest || needsRefresh || pending) return;
    const digest = screen.digest;
    const expiry = Date.parse(expires + "Z") / 1000;
    if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000) ||
        (screen.accreditation?.expiresAt && expiry > screen.accreditation.expiresAt)) {
      setError("Choose a future expiry in UTC within the accreditation term.");
      return;
    }
    await run("Connecting issuer wallet…", async () => {
      const wallet = pickWallet(screen.issuer, (window as Window & { ethereum?: Eip1193 }).ethereum ?? null);
      if (!wallet) throw new ApiError(400, "issuer_mismatch", "");
      const accounts = await wallet.request({ method: "eth_requestAccounts" }) as string[];
      const account = accounts[0];
      if (account?.toLowerCase() !== screen.issuer.toLowerCase()) throw new ApiError(403, "issuer_mismatch", "");
      await ensureBase(wallet);
      setBusy("Preparing the Master Certificate…");
      const prepared = await api.masterPrepare(project.id, digest, expiry);
      if (!preparedMatches(prepared, screen, expiry)) throw new ApiError(409, "prepared_mismatch", "");
      if (String(await wallet.request({ method: "eth_chainId" })).toLowerCase() !== BASE_CHAIN) {
        throw new ApiError(409, "wrong_chain", "");
      }
      setBusy("Confirm the signature in your issuer wallet…");
      const signature = await wallet.request({ method: "eth_signTypedData_v4", params: [account, JSON.stringify(prepared.typedData)] });
      if (typeof signature !== "string" || !signature) throw new ApiError(400, "invalid_signature", "");
      setBusy("Waiting for confirmation on Base…");
      setNeedsRefresh(true);
      update(await api.masterSubmit(project.id, digest, account, signature));
    });
  }

  return <Modal label="Issue Master Certificate" className="modal wc-apply wc-master-issuance" onClose={() => { if (!locked.current) onClose(); }}>
    <h2>Issue Master Certificate</h2>
    <p>{project.name}</p>
    {error && <p role="alert" className="s-warn">{error}</p>}
    {busy && <p role="status">{busy}</p>}
    {feedback && <p role="status">{feedback}</p>}
    {!model || !screen ? (error
      ? <button className="btn sm" onClick={() => { setError(""); setLoadAttempt(attempt => attempt + 1); }}>Retry</button>
      : <p role="status">Loading assessment versions…</p>) : <>
      {!!screen.reviews.length && <label className="wc-master-field">Assessment version
        <select className="ctl" value={screen.digest ?? ""} disabled={!!busy} onChange={event => void select(event.target.value)}>
          {screen.reviews.map(review => {
            const version = model.listing.versions.find(item => item.digest === review.digest);
            return <option key={review.digest} value={review.digest}>
              {version?.assessmentVersion || `Revision ${review.revision}`}
              {review.digest === model.listing.publishedDigest ? " · Published on site" : ""}
            </option>;
          })}
        </select>
      </label>}
      {screen.accreditation && <dl className="wc-master-fields">
        <div><dt>Issuer wallet</dt><dd><code>{screen.issuer}</code></dd></div>
        <div><dt>Network</dt><dd>{screen.network}</dd></div>
        <div><dt>Accreditation</dt><dd>{screen.accreditation.state} · <a href={`https://base.easscan.org/attestation/view/${screen.accreditation.uid}`} target="_blank" rel="noreferrer">View on EAS ↗</a></dd></div>
        <div><dt>Scope</dt><dd>{screen.scope}</dd></div>
        {screen.assessmentId && <div><dt>Assessment ID</dt><dd><code>{screen.assessmentId}</code></dd></div>}
        {screen.assessmentHash && <div><dt>Assessment hash</dt><dd><code>{screen.assessmentHash}</code></dd></div>}
        {screen.digest && <div><dt>Package digest</dt><dd><code>{screen.digest}</code></dd></div>}
      </dl>}
      {!!screen.criteria?.length && <details className="wc-master-criteria">
        <summary>Assessment criteria</summary>
        <ul>{screen.criteria.map(item => <li key={item.key}>{item.title} · Pass {item.min} · Maximum {item.max}</li>)}</ul>
      </details>}
      {issued ? <div className="wc-record">
        <p role="status">Master Certificate issued · {issued.recordState ?? "Confirmed"}</p>
        <p>UID <code>{issued.uid}</code></p>
        <div className="wc-actions">
          {screen.explorer && <a href={screen.explorer} target="_blank" rel="noreferrer">View on EAS ↗</a>}
          {issued.txHash && <a href={`https://basescan.org/tx/${issued.txHash}`} target="_blank" rel="noreferrer">View transaction ↗</a>}
          {selected?.publicUrl && <a href={selected.publicUrl} target="_blank" rel="noreferrer">View public programme ↗</a>}
        </div>
      </div> : <>
        {screen.reason && <p>{screen.reason}</p>}
        {screen.issue?.error && <p role="alert">{screen.issue.error}</p>}
        {screen.ready && !needsRefresh && !pending && <form className="wc-form wc-master-form" onSubmit={sign}>
          <label>Master Certificate expires (UTC)
            <input className="ctl" type="datetime-local" value={expires} required disabled={!!busy}
              max={screen.accreditation?.expiresAt ? utcInput(screen.accreditation.expiresAt) : undefined}
              onChange={event => setExpires(event.target.value)} />
          </label>
          <p className="wc-meta">Your wallet signs the EAS attestation. Licensr sends the Base transaction and pays for gas.</p>
          <button className="btn primary" type="submit" disabled={!!busy}>Sign with the issuer wallet</button>
        </form>}
        {screen.digest && (needsRefresh || pending) && <button className="btn sm" disabled={!!busy} onClick={() => {
          const digest = screen.digest!;
          void run("Checking issuance status…", async () => {
            if (screen.issue?.status === "needs_reconciliation") {
              const result = await api.masterReconcile(project.id, digest);
              update(result.view);
              setFeedback(result.message);
            } else {
              update(await api.masterScreen(project.id, digest));
            }
          });
        }}>Check issuance status</button>}
      </>}
    </>}
    <div className="wc-actions">
      <button className="btn sm" type="button" disabled={!!busy} onClick={onClose}>Close</button>
    </div>
  </Modal>;
}
