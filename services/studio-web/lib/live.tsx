"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError, errorText, type Issuer, type Run, type Session, type WorkflowProject } from "./api";
import { signOutWallets } from "./wallet-bridge";

type Gate = "loading" | "signin" | "ready" | "offline";
const unauthorized = (e: unknown) => e instanceof ApiError && e.status === 401;

function useCabinetSession() {
  const [gate, setGate] = useState<Gate>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [issuer, setIssuer] = useState<Issuer | null>(null);
  const [offlineWhy, setOffline] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [lastError, setError] = useState("");
  const locked = useRef(false);
  const runKeys = useRef(new Map<string, string>());

  const signedOut = useCallback(() => {
    setSession(null);
    setIssuer(null);
    runKeys.current.clear();
    setGate("signin");
  }, []);

  const boot = useCallback(async () => {
    try {
      const current = await api.session();
      const profile = await api.issuer();
      setSession(current);
      setIssuer(profile);
      setGate("ready");
    } catch (e) {
      if (unauthorized(e)) return signedOut();
      setOffline(e instanceof ApiError ? `${e.status} ${e.code}` : "server unreachable");
      setGate("offline");
    }
  }, [signedOut]);
  useEffect(() => { void boot(); }, [boot]);

  const pollIssuer = useCallback(async () => {
    try { setIssuer(await api.issuer()); }
    catch (e) { if (unauthorized(e)) signedOut(); }
  }, [signedOut]);
  useEffect(() => {
    if (gate !== "ready" || issuer?.status !== "submitted") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void pollIssuer();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [gate, issuer?.status, pollIssuer]);

  async function perform<T>(label: string, action: () => Promise<T>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(label);
    setError("");
    try { return await action(); }
    catch (e) {
      setError(errorText(e));
      if (unauthorized(e)) signedOut();
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }

  const act = {
    boot, pollIssuer,
    async logout() {
      try { await api.logout(); } catch (e) { if (!unauthorized(e)) return false; }
      await signOutWallets();
      window.location.reload();
      return true;
    },
    async saveProfile(profile: Partial<Issuer["profile"]>) {
      const updated = await perform("Saving application", () => api.saveProfile(profile));
      if (updated) setIssuer(updated);
      return !!updated;
    },
    async submitApplication() {
      await perform("Submitting an application", async () => {
        await api.submitApplication();
        setIssuer(await api.issuer());
      });
    },
    async startRun(project: WorkflowProject, runs: Run[]) {
      if (project.methodology.status !== "fixed" || runs.some(r => r.status === "pending" || r.status === "running")) return;
      const revision = project.methodology.revision;
      const slot = `${project.id}:${revision}`;
      await perform("Starting the run", async () => {
        // Reuse the key on retry if the server accepted the run but its response was lost.
        const key = runKeys.current.get(slot) ?? crypto.randomUUID();
        runKeys.current.set(slot, key);
        await api.startRun(project.id, revision, key);
        runKeys.current.delete(slot);
      });
    },
  };
  return { gate, session, issuer, offlineWhy, busy, lastError, act };
}

const LiveContext = createContext<ReturnType<typeof useCabinetSession> | null>(null);

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const value = useCabinetSession();
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  const value = useContext(LiveContext);
  if (!value) throw new Error("useLive outside LiveProvider");
  return value;
}
