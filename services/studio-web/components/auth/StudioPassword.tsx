"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { Modal } from "../Modal";

export function StudioPassword({ setupFor, onClose, onSignIn }: {
  setupFor?: string; onClose: () => void; onSignIn?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const title = setupFor ? "Set Studio password" : "Sign in with password";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const username = String(data.get("username") ?? "");
    const password = String(data.get("password") ?? "");
    setError("");
    if (setupFor && password !== data.get("confirm")) { setError("Passwords must match."); return; }
    setBusy(true);
    try {
      if (setupFor) {
        const result = await api.setPassword(username, password);
        form.reset();
        setSaved(result.username);
      } else {
        await api.passwordLogin(username, password);
        form.reset();
        await onSignIn?.();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally { setBusy(false); }
  }

  return <Modal label={title} onClose={onClose}><h2>{title}</h2>
    {setupFor && <p className="small muted">Issuer wallet <code style={{ overflowWrap: "anywhere" }}>{setupFor}</code></p>}
    {saved ? <p role="status">Password saved. Sign in to this workspace as <b>{saved}</b>.</p> :
    <form className="wc-form" onSubmit={submit}>
      <label>Username<input className="ctl" name="username" autoComplete="username" data-autofocus="" autoCapitalize="none"
        spellCheck={false} required minLength={3} maxLength={64} /></label>
      <label>{setupFor ? "New password" : "Password"}<input className="ctl" name="password" type="password" required
        autoComplete={setupFor ? "new-password" : "current-password"} minLength={setupFor ? 15 : undefined} maxLength={256} /></label>
      {setupFor && <><span className="small muted">Use at least 15 characters.</span><label>Confirm password<input className="ctl" name="confirm" type="password" autoComplete="new-password" required /></label></>}
      {error && <p role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Please wait…" : setupFor ? "Save password" : "Sign in"}</button>
    </form>}
    <button type="button" className="btn sm" onClick={onClose}>{saved ? "Done" : "Close"}</button>
  </Modal>;
}
