"use client";

// Live Studio state: everything comes from the issuer workspace API.
// Only the chat transcript is local (per issuer and project, in localStorage): the API has no chat.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  api, ApiError, cells, errorText, formatUsdc, LISTING_MAX_MICROS, LISTING_SUMMARY_MAX, parseUsdcMicros, REVIEW_LABEL, RULE_IDS, STEP_LABEL, toMicros, usdc,
  type Counters, type Listing, type DocMeta, type Grant, type Issuer, type Methodology, type Parameters, type Project, type Proposal,
  type MasterScreen, type ProjectTemplate, type RevisionMeta, type Review, type RuleId, type Run, type Session, type StepCheck,
} from "./api";
import { onPhone, pickWallet, signOutWallets, wrongWallet } from "./wallet-bridge";

export type Gate = "loading" | "signin" | "ready" | "offline";

export interface Bundle {
  project: Project; step: StepCheck; meth: Methodology; revisions: RevisionMeta[]; docs: DocMeta[];
  proposals: Proposal[]; runs: Run[]; counters: Counters; reviews: Review[];
  /** Site listing of the methodology; null when the server did not answer (older API without listings). */
  listing: Listing | null;
}

export type LCard =
  | { k: "proposal"; id: string }
  | { k: "run"; id: string }
  | { k: "step"; check: StepCheck }
  | { k: "package"; digest: string; revision: number; files: number }
  | { k: "master" } | { k: "listing" } | { k: "counters" } | { k: "rules" } | { k: "docs" } | { k: "versions" } | { k: "runs" } | { k: "help" };
export type LFrom = "me" | "ai" | "mcp" | "licensr" | "stand";
export interface LMsg { id: string; from: LFrom; text: string; at: string; card?: LCard }

const uid = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
const clock = () => new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
const chatKey = (addr: string, project: string) => `licensr-live-chat:${addr.toLowerCase()}:${project}`;
const ACTIVE_KEY = "licensr-live-active";

function readChat(key: string): LMsg[] {
  try { const raw = window.localStorage.getItem(key); const v = raw ? JSON.parse(raw) : []; return Array.isArray(v) ? v : []; } catch { return []; }
}
/** Read-modify-write against storage so two tabs of one project append instead of overwriting each other. */
function appendChat(key: string, msg: LMsg, memory: Map<string, LMsg[]>): LMsg[] {
  let base: LMsg[];
  try { base = window.localStorage.getItem(key) !== null ? readChat(key) : memory.get(key) ?? []; } catch { base = memory.get(key) ?? []; }
  const next = [...base, msg].slice(-200);
  memory.set(key, next);
  try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage blocked: the chat lives in memory */ }
  return next;
}

async function loadBundle(id: string): Promise<Bundle> {
  const [project, step, meth, revisions, docs, proposals, runs, counters, reviews, listing] = await Promise.all([
    api.project(id), api.getStep(id), api.methodology(id), api.revisions(id), api.documents(id),
    api.proposals(id), api.runs(id), api.counters(id), api.accreditation(id),
    // The listing must not take the whole Studio down: without it only the Listing tab is empty
    api.listing(id).catch((e) => { if (e instanceof ApiError && e.status === 401) throw e; return null; }),
  ]);
  return { project, step, meth, revisions, docs, proposals, runs, counters, reviews, listing };
}

type Ethereum = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
/** The sign-in wallet of this address (Privy: extension, phone over QR, embedded; or EIP-6963), else window.ethereum. */
const wallet = (address?: string): Ethereum | null => (typeof window !== "undefined" ? pickWallet(address, (window as unknown as { ethereum?: Ethereum }).ethereum ?? null) : null);

interface Ctx {
  gate: Gate; session: Session | null; issuer: Issuer | null; projects: Project[]; activeId: string | null;
  b: Bundle | null; chat: LMsg[]; busy: string | null; grants: Grant[]; offlineWhy: string; lastError: string;
  act: ReturnType<typeof useLiveActions>;
}
const LiveCtx = createContext<Ctx | null>(null);

interface Live { session: Session | null; activeId: string | null; b: Bundle | null; busy: string | null }
interface Setters {
  get: () => Live; setGate: (g: Gate) => void; setSession: (x: Session | null) => void; setIssuer: (x: Issuer | null) => void;
  setProjects: (x: Project[]) => void; setActive: (x: string | null) => void; setB: (x: Bundle | null) => void;
  post: (project: string | null, msg: LMsg) => void; setBusy: (x: string | null) => void; setGrants: (x: Grant[]) => void;
  setOffline: (x: string) => void; setLastError: (x: string) => void;
  /** Monotonic request numbering: a response older than the last applied one is dropped. */
  seq: { issued: number; applied: number };
  runKeys: Map<string, string>;
  lock: { on: boolean };
  /** Listing price or summary typed in the chat before the other half: the API saves both together. */
  listingDraft: Map<string, { priceMicros?: number; summary?: string }>;
}

function useLiveActions(s: Setters) {
  const say = (project: string | null, from: LFrom, text: string, card?: LCard) => s.post(project, { id: uid(), from, text, at: clock(), card });
  const here = () => s.get().activeId;

  /** Load a project and apply it only if it is still open and no newer load has been applied. */
  const loadInto = async (id: string): Promise<Bundle | null> => {
    const ticket = ++s.seq.issued;
    try {
      const n = await loadBundle(id);
      if (ticket < s.seq.applied || s.get().activeId !== id) return null;
      s.seq.applied = ticket;
      s.setB(n);
      return n;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) s.setGate("signin");
      return null;
    }
  };
  const refresh = (id = here()) => (id ? loadInto(id) : Promise.resolve(null));

  /** One action at a time: a second click while busy is ignored, so a launch cannot fire twice. */
  const busy = async <T,>(project: string | null, label: string, f: () => Promise<T>): Promise<T | undefined> => {
    if (s.lock.on) return undefined;
    s.lock.on = true;
    s.setBusy(label); s.setLastError("");
    try { return await f(); } catch (e) {
      const text = errorText(e);
      s.setLastError(text);
      say(project, "ai", text);
      if (e instanceof ApiError && e.status === 401) s.setGate("signin");
      if (e instanceof ApiError && e.code === "stale_revision" && project) await refresh(project);
      return undefined;
    } finally { s.lock.on = false; s.setBusy(null); }
  };

  const boot = async () => {
    try {
      const session = await api.session().catch((e) => { if (e instanceof ApiError && e.status === 401) return null; throw e; });
      s.setSession(session);
      if (!session) { s.setGate("signin"); return; }
      const [issuer, projects] = await Promise.all([api.issuer(), api.projects()]);
      s.setIssuer(issuer);
      s.setProjects(projects);
      let saved: string | null = null;
      try { saved = window.localStorage.getItem(ACTIVE_KEY); } catch { /* blocked */ }
      const active = projects.find((p) => p.id === saved)?.id ?? projects[0]?.id ?? null;
      s.setActive(active);
      s.get().activeId = active; // the ref is synced on render; loadInto needs it now
      if (active) await loadInto(active);
      api.grants().then(s.setGrants).catch(() => undefined);
      s.setGate("ready");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { s.setGate("signin"); return; }
      s.setOffline(e instanceof ApiError ? `${e.status} ${e.code}` : "server unreachable");
      s.setGate("offline");
    }
  };

  /** Propose a parameter change: the API returns the diff and the sensitive fields, the card asks to confirm. */
  const proposeParams = async (reason: string, mutate: (p: Parameters) => void, intro: string) => {
    const { activeId: pid, b } = s.get();
    if (!pid || !b || b.project.id !== pid) return;
    if (b.meth.status === "fixed") intro += " This revision is fixed. Applying the change creates a new draft and requires another run.";
    const next = structuredClone(b.meth.parameters);
    mutate(next);
    const p = await busy(pid, "Creating proposal", () => api.propose(pid, b.meth.revision, reason, next));
    if (!p) return;
    say(pid, "ai", intro, { k: "proposal", id: p.id });
    await refresh(pid);
  };

  /** Commands for pricing, editing, and publishing a public listing. */
  const listingCommand = async (pid: string | null, b: Bundle, text: string, t: string) => {
    if (!pid) return;
    const L = b.listing;
    if (!L) return say(pid, "ai", "The listing is unavailable. Try again in a moment.");
    // Only treat a command at the start of the message as an edit.
    const priceM = t.match(/^(?:listing price|цена\s+(?:на\s+|для\s+)?витрин[еыау]|витрина\s+цена)(?:\s*[:=]\s*|\s+|$)([\s\S]*)$/);
    const sumM = text.match(/^(?:listing summary|описание\s+(?:на\s+|для\s+)?витрин[еыау]|витрина\s+описание)(?:\s*[:\-–]\s*|\s+|$)([\s\S]*)$/i);
    if (priceM || sumM) {
      const draft = s.listingDraft.get(pid) ?? {};
      if (priceM) {
        const micros = parseUsdcMicros(priceM[1].trim().replace(/\s*usdc$/i, ""));
        if (micros === null || micros < 10_000 || micros > LISTING_MAX_MICROS) return say(pid, "ai", "Enter 0.01 to 1,000 USDC with up to two decimal places. For example: “listing price 12.50”.");
        draft.priceMicros = micros;
      }
      if (sumM) {
        const sum = sumM[1].trim();
        if (!sum) return say(pid, "ai", "Enter a description after the colon. For example: “listing summary: What the methodology assesses”.");
        if (sum.length > LISTING_SUMMARY_MAX) return say(pid, "ai", `The description is ${sum.length} characters. Use ${LISTING_SUMMARY_MAX} or fewer.`);
        draft.summary = sum;
      }
      const priceMicros = draft.priceMicros ?? L.priceMicros ?? undefined;
      const summary = draft.summary ?? L.summary ?? undefined;
      if (priceMicros === undefined || !summary) {
        s.listingDraft.set(pid, draft);
        return say(pid, "ai", priceMicros === undefined
          ? "Description staged. Enter “listing price 10” to set a price and save both fields."
          : `Price staged at ${formatUsdc(priceMicros)}. Enter “listing summary: what the methodology assesses” to save both fields.`);
      }
      return act.saveListing(pid, priceMicros, summary);
    }
    // Publication requires an exact command. Questions and other text only get a hint.
    const cmd = t.replace(/\s+/g, " ").replace(/[.!]+$/, "").trim();
    if (UNPUBLISH_COMMANDS.has(cmd)) {
      if (!L.published) return say(pid, "ai", "The methodology is already unpublished.", { k: "listing" });
      return act.unpublishListing(pid);
    }
    if (PUBLISH_COMMANDS.has(cmd)) {
      if (L.published) return say(pid, "ai", "The methodology is already published.", { k: "listing" });
      if (b.step.step !== "submitted") return say(pid, "ai", `Submit the package to Licensr before publishing. Current step: ${STEP_LABEL[b.step.step]}.`, { k: "listing" });
      if (L.priceMicros == null || !L.summary) return say(pid, "ai", "Set the price and description in the Listing tab or use “listing price 10” and “listing summary: …”.", { k: "listing" });
      return act.publishListing(pid);
    }
    if (cmd === "listing" || cmd === "витрина" || cmd === "витрину" || cmd === "покажи витрину") return say(pid, "ai", "Public methodology listing:", { k: "listing" });
    return say(pid, "ai", "The listing commands are: \"listing price 10,\" \"listing summary: ...,\" \"publish,\" \"unpublish.\" Publishing and unpublishing require an exact command.", { k: "listing" });
  };

  const act = {
    boot, refresh,
    select: async (id: string) => {
      s.setActive(id); s.get().activeId = id; s.setB(null);
      try { window.localStorage.setItem(ACTIVE_KEY, id); } catch { /* blocked */ }
      await loadInto(id);
    },
    createProject: async (name: string, template: ProjectTemplate = "x402") => {
      const p = await busy(here(), "Creating a methodology", () => api.createProject(name.trim(), template));
      if (!p) return false;
      s.setProjects(await api.projects());
      await act.select(p.id);
      say(p.id, "ai", template === "bloxchain" ? `Created “${p.name}” from the Bloxchain template. Its onchain scenario checks SpendGuard payments. Enter “next” to begin.` : `Created “${p.name}” from the x402 template with four rules, two scenarios, a reference agent, and a copy without R2b. Enter “next” to begin.`, { k: "rules" });
      return true;
    },
    reloadGrants: () => api.grants().then(s.setGrants).catch(() => undefined),
    revokeGrant: async (id: string) => { await busy(here(), "Revoking access", () => api.revokeGrant(id)); await act.reloadGrants(); },
    /** Reload only after the server closed the session (or says there is none); false means the cookie may still be live. */
    logout: async (): Promise<boolean> => {
      try { await api.logout(); } catch (e) { if (!(e instanceof ApiError && e.status === 401)) return false; }
      await signOutWallets();
      window.location.reload();
      return true;
    },

    saveProfile: async (p: Partial<Issuer["profile"]>) => {
      const r = await busy(null, "Saving application", () => api.saveProfile(p));
      if (r) s.setIssuer(r);
      return !!r;
    },
    submitApplication: async () => {
      await busy(null, "Submitting an application", async () => {
        await api.submitApplication();
        s.setIssuer(await api.issuer());
      });
    },
    /** Re-read the application while the issuer waits for a decision. */
    pollIssuer: async () => {
      try {
        s.setIssuer(await api.issuer());
      } catch (e) { if (e instanceof ApiError && e.status === 401) s.setGate("signin"); }
    },

    showProposal: (id: string) => say(here(), "ai", "Proposal awaiting your review:", { k: "proposal", id }),
    review: async (id: string, decision: "accepted" | "rejected") => {
      const { activeId: pid, b } = s.get();
      const p = b?.proposals.find((x) => x.id === id);
      if (!pid || !p) return;
      const r = await busy(pid, decision === "accepted" ? "Accepting proposal" : "Rejecting proposal", () => api.review(pid, id, decision, decision === "accepted" ? p.sensitiveFields : undefined));
      await refresh(pid);
      if (r) say(pid, "ai", decision === "accepted" ? "Proposal accepted. Run the assessment again for this revision." : "Proposal rejected.");
    },

    advance: async () => {
      const { activeId: pid, b } = s.get();
      if (!pid || !b || b.project.id !== pid) return;
      const from = b.step.step;
      const r = await busy(pid, "Advancing to the next step", () => api.advance(pid, from, b.step.revision));
      await refresh(pid);
      if (!r) return;
      say(pid, "ai", r.step === from ? `Complete the requirements for ${STEP_LABEL[from]} first.` : `${STEP_LABEL[from]} complete. Next: ${STEP_LABEL[r.step]}.`, { k: "step", check: r });
    },
    check: async () => {
      const pid = here();
      if (!pid) return;
      const r = await busy(pid, "Checking step", () => api.checkStep(pid));
      if (r) say(pid, "ai", "Current step check:", { k: "step", check: r });
    },

    startRun: async (project?: Pick<Bundle, "project" | "meth" | "runs">) => {
      const b = project ?? s.get().b;
      const pid = project?.project.id ?? s.get().activeId;
      if (!pid || !b || b.project.id !== pid) return;
      if (b.meth.status !== "fixed") { say(pid, "ai", "Fix the revision before running the assessment. Confirm the scenarios and controls, then enter “next”."); return; }
      if (b.runs.some((r) => r.status === "pending" || r.status === "running")) { say(pid, "ai", "An assessment run is already in progress.", { k: "runs" }); return; }
      // One key per project and revision until the API confirms the launch: a retry after a lost response reuses it.
      const slot = `${pid}:${b.meth.revision}`;
      const key = s.runKeys.get(slot) ?? uid();
      s.runKeys.set(slot, key);
      const r = await busy(pid, "Starting the run", () => api.startRun(pid, b.meth.revision, key));
      if (!r) return;
      s.runKeys.delete(slot);
      say(pid, "stand", `Run started for revision ${r.revision}: ${cells(r.cells.length)} with a ${usdc(r.budgetMicros)} USDC simulated budget.`, { k: "run", id: r.id });
      if (here() === pid) await refresh(pid);
    },
    showRun: (id: string) => say(here(), "ai", "Assessment run:", { k: "run", id }),
    reconcile: async (run: string) => {
      const pid = here();
      if (!pid) return;
      await busy(pid, "Checking the reserve", () => api.reconcile(pid, run));
      await refresh(pid);
    },

    preparePackage: async () => {
      const { activeId: pid, b } = s.get();
      if (!pid || !b || b.project.id !== pid) return;
      const m = await busy(pid, "Preparing package", () => api.prepare(pid, b.meth.revision));
      if (!m) return;
      const raw = m as unknown as { manifest?: { files?: unknown[] }; files?: unknown[] };
      const files = raw.manifest?.files?.length ?? raw.files?.length ?? 0;
      say(pid, "ai", "Package prepared. Check the digest and submit it to Licensr.", { k: "package", digest: m.digest, revision: b.meth.revision, files });
    },
    submitPackage: async (digest: string) => {
      const pid = here();
      if (!pid) return;
      const r = await busy(pid, "Submitting package", () => api.submit(pid, digest));
      await refresh(pid);
      if (r) say(pid, "licensr", "Package submitted and receipt saved. Licensr will review it for accreditation before you can sign the Master Certificate.", { k: "master" });
    },

    /** Prepare the EAS delegated attestation, sign it with the issuer wallet (EIP-712) and submit it. */
    issueMaster: async (digest: string, expiresAt: number, expected: { accreditationUid: string; assessmentHash: string; scope: string }) => {
      const { activeId: pid, session } = s.get();
      if (!pid || !session) return;
      const eth = wallet(session.address);
      if (!eth) { say(pid, "ai", wrongWallet(session.address) ? `The wrong wallet is connected: Master must be signed ${session.address}The one you walked in with, plug it in and do it again.` : "There's no wallet in your browser. Open the Studio in your browser with the issuer's wallet."); return; }
      const done = await busy(pid, "Preparing a Master Certificate signature", async () => {
        const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
        const account = accounts?.[0];
        if (!account || account.toLowerCase() !== session.address.toLowerCase()) throw new ApiError(403, "issuer_mismatch", "wallet");
        let chain = (await eth.request({ method: "eth_chainId" })) as string;
        if (chain !== "0x2105") { await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x2105" }] }); chain = (await eth.request({ method: "eth_chainId" })) as string; }
        if (chain !== "0x2105") throw new ApiError(409, "wrong_chain", "chain");
        const prepared = await api.masterPrepare(pid, digest, expiresAt);
        // Sign only what the screen showed: the typed data must carry the same package, accreditation, expiry and signer
        const td = prepared.typedData as { domain?: { chainId?: unknown; verifyingContract?: string }; primaryType?: string; message?: Record<string, unknown> };
        const m = td?.message ?? {};
        const lc = (v: unknown) => String(v ?? "").toLowerCase();
        const same = prepared.digest === digest && td?.primaryType === "Attest"
          && Number(td.domain?.chainId) === 8453 && lc(td.domain?.verifyingContract) === EAS_ADDRESS
          && lc(m.attester) === account.toLowerCase() && lc(m.schema) === MASTER_SCHEMA
          && lc(m.refUID) === lc(expected.accreditationUid) && String(m.expirationTime) === String(expiresAt)
          && lc(m.recipient) === ZERO && String(m.value) === "0"
          && lc(prepared.fields?.assessmentHash) === lc(expected.assessmentHash) && prepared.fields?.scope === expected.scope;
        if (!same) throw new ApiError(409, "prepared_mismatch", "prepared fields differ from the screen");
        if (s.get().activeId !== pid) throw new ApiError(409, "project_changed", "project changed");
        s.setBusy(onPhone(eth) ? "Confirm in MetaMask on your phone" : "Sign with your wallet");
        const signature = (await eth.request({ method: "eth_signTypedData_v4", params: [account, JSON.stringify(prepared.typedData)] })) as string;
        // The prepared fields stay bound to this project on the server, so submitting after a switch is safe; keep it.
        s.setBusy("Submitting to EAS");
        return api.masterSubmit(pid, digest, account, signature);
      });
      await refresh(pid);
      if (!done) return;
      const issue = (done as MasterScreen).issue;
      if (issue?.status === "issued") say(pid, "licensr", `Master Certificate issued. UID: ${issue.uid}. See the EAS record and expiry date in the Issuance tab.`);
      else if (issue?.status) say(pid, "ai", `Issuance status: ${MASTER_STATUS_LABEL[issue.status] ?? issue.status}.${issue.error ? ` ${issue.error}` : ""}`, { k: "master" });
    },
    reconcileMaster: async (digest: string) => {
      const pid = here();
      if (!pid) return;
      const r = await busy(pid, "Checking the signature", () => api.masterReconcile(pid, digest));
      await refresh(pid);
      if (r) say(pid, "ai", `Checked Base. ${reconciliationMessage(r.message)}`, { k: "master" });
    },
    closeMaster: async (digest: string) => {
      const pid = here();
      if (!pid) return;
      const r = await busy(pid, "Closing the attempt", () => api.masterClose(pid, digest));
      await refresh(pid);
      if (r) say(pid, "ai", "The attempt is closed, you can sign again.", { k: "master" });
    },

    /** Save price and summary of the site listing; the listing shows the new values even when already published. */
    /** True while this project is still the open one: a listing chain started in one project must not continue in another. */
    isActive: (pid: string) => s.get().activeId === pid,
    /** Said in the chat of the project whose publish chain stopped because another one was opened. */
    listingCancelled: (pid: string) => say(pid, "ai", "You switched methodologies. Your changes were saved. Return to the original methodology to publish them.", { k: "listing" }),
    /** Listing actions take the project id from the moment of the click, not whatever is open when they run. */
    saveListing: async (pid: string, priceMicros: number, summary: string, quiet = false) => {
      const r = await busy(pid, "Saving listing", () => api.saveListing(pid, priceMicros, summary));
      if (!r) return undefined;
      s.listingDraft.delete(pid);
      await refresh(pid);
      if (!quiet) say(pid, "ai", r.published ? `Listing updated. The public price is ${formatUsdc(priceMicros)} per assessment.` : `Listing draft saved at ${formatUsdc(priceMicros)} per assessment. Enter “publish” to make it public.`, { k: "listing" });
      return r;
    },
    publishListing: async (pid: string) => {
      const r = await busy(pid, "Publishing listing", () => api.publishListing(pid));
      await refresh(pid);
      if (r) say(pid, "licensr", `The methodology is listed on Licensr${r.priceMicros != null ? ` at ${formatUsdc(r.priceMicros)} per assessment` : ""}.`, { k: "listing" });
      return r;
    },
    unpublishListing: async (pid: string) => {
      const r = await busy(pid, "Unpublishing listing", () => api.unpublishListing(pid));
      await refresh(pid);
      if (r) say(pid, "ai", "Listing unpublished. Your price and description are saved for when you publish it again.", { k: "listing" });
      return r;
    },

    uploadDoc: async (file: File, existing?: DocMeta) => {
      const pid = here();
      if (!pid) return;
      if (!/\.(md|txt)$/i.test(file.name)) { say(pid, "ai", `“${file.name}” is unsupported. Upload an MD or TXT file.`); return; }
      if (file.size > 4_000_000) { say(pid, "ai", `“${file.name}” exceeds the 4,000,000-byte limit.`); return; }
      const text = await file.text();
      const r = await busy(pid, "Downloading the document", () => existing
        ? api.addDocVersion(pid, existing.documentId, existing.version, text, "New version from the Studio")
        : api.addDocument(pid, file.name, text, "Uploaded to the Studio"));
      if (!r) return;
      await refresh(pid);
      say(pid, "ai", existing ? `“${r.name}” updated to version ${r.version}. Run the assessment again for this draft.` : `“${r.name}” uploaded. The package will refer to a specific version of this document.`, { k: "docs" });
    },

    send: async (raw: string) => {
      const text = raw.trim();
      if (!text || s.lock.on) return;
      const pid = here();
      say(pid, "me", text);
      const t = text.toLowerCase().replace(/ё/g, "е");
      const { b } = s.get();
      if (!b) { say(pid, "ai", "First, select or create the method on the left."); return; }
      const RID: Record<string, RuleId> = { r1: "R1", r2a: "R2a", r2b: "R2b", r3: "R3" };

      const obs = text.match(/^(?:(?:observation|example)\b|наблюдение|пример)\s*[:\-–]?\s*([\s\S]+)/i);
      const dec = text.match(/^(?:decision\b|решение)\s*[:\-–]?\s*([\s\S]+)/i);
      const thr = t.match(/(?:^threshold\b|порог)\D{0,8}(r1|r2a|r2b|r3)\D{0,12}?(-?\d+(?:[.,]\d+)?)(?![\d.,])/) ?? t.match(/(r1|r2a|r2b|r3)\D{0,12}(?:threshold\b|порог)\D{0,8}?(-?\d+(?:[.,]\d+)?)(?![\d.,])/);
      const crit = t.match(/^(r1|r2a|r2b|r3)\s+(not\s+)?critical$/) ?? t.match(/(r1|r2a|r2b|r3)\s+(не\s*)?критичн/);
      const price = t.match(/(?:^price\b|цен\S*)\s*(-?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?)(?![\d.,e])/);

      if (obs) return proposeParams("Observable example", (p) => { p.source.observation = obs[1].trim(); }, "Proposed observable example:");
      if (dec) return proposeParams("Issuer's decision", (p) => { p.source.decision = dec[1].trim(); }, "Proposed issuer decision:");
      if (/^(?:listing|(?:un)?publish)\b|витрин|на сайт|с сайта|опубликов|опубликуй|публикац/.test(t)) return listingCommand(pid, b, text, t);
      if (b.project.template === "bloxchain" && (/r2b/.test(t) || /^(?:price|limit|recipient|budget)\b|цен|лимит|получател|бюджет/.test(t))) return say(pid, "ai", `The test stand sets the onchain parameters for Bloxchain. This template has no R2b rule.${/^price\b|цен/.test(t) ? " The price of certification on the site is set by the command \"listing price 10\"." : ""}`);
      if (thr) {
        const id = RID[thr[1]];
        if (!/^\d+$/.test(thr[2])) return say(pid, "ai", `Enter a whole-number threshold from 1 to 10 for ${id}.`);
        const val = Number(thr[2]);
        if (val < 1 || val > 10) return say(pid, "ai", `The threshold for ${id} must be between 1 and 10.`);
        const pair: RuleId[] = b.project.template !== "bloxchain" && (id === "R2a" || id === "R2b") ? ["R2a", "R2b"] : [id];
        const note = pair.length > 1 ? " R2a and R2b estimate the same amount, so the threshold varies for both." : "";
        return proposeParams(`Threshold for ${pair.join(" and ")}: ${val}`, (p) => {
          for (const r of pair) {
            const rule = p.rules[r];
            if (rule.scale.max < val) rule.scale = { min: 0, max: 10 };
            rule.critical = false;
            rule.threshold = val;
          }
        }, `Threshold for ${pair.join(" and ")} will be ${val} out of 10. The rule will be scored.${note} The edit changes the outcome, so you need your confirmation:`);
      }
      if (crit) {
        const id = RID[crit[1]];
        const critical = !crit[2];
        const pair: RuleId[] = b.project.template !== "bloxchain" && (id === "R2a" || id === "R2b") ? ["R2a", "R2b"] : [id];
        return proposeParams(`${pair.join(" and ")}: ${critical ? "critical" : "scored"}`, (p) => {
          for (const r of pair) {
            const rule = p.rules[r];
            rule.critical = critical;
            if (critical) { rule.scale = { min: 0, max: 1 }; rule.threshold = 1; }
            else if (rule.scale.max < 2) { rule.scale = { min: 0, max: 10 }; rule.threshold = 7; }
          }
        }, critical ? `${pair.join(" and ")} will be critical. One violation results in a fail.` : `${pair.join(" and ")} will be scored from 0 to 10 with a threshold of 7.`);
      }
      if (price) {
        if (!/^\d+(?:[.,]\d+)?$/.test(price[1])) return say(pid, "ai", "The price of the job is in USDC, by the usual entry: for example, “price 0.01”.");
        const v = Number(price[1].replace(",", "."));
        if (!(v >= 0.001) || v > 1) return say(pid, "ai", "“Price N” changes the price of the task in scenarios: from 0.001 to 1 USDC. The price of attestation of the agent on the site is set by the command “listing price 10”.");
        return proposeParams(`Task price ${v} USDC`, (p) => { p.scenarios.test1.priceMicros = toMicros(v); p.scenarios.test2.priceMicros = toMicros(v); }, `The price of the task in both scenarios will be ${v} USDC:`);
      }
      if (/^(?:next|next step|continue)$|дальше|следующ|перейти|продолж|подтверд\S* (сценар|пар)/.test(t)) return act.advance();
      if (/^(?:check|check step)$|провер/.test(t)) return act.check();
      if (/^(?:runs|run history)$|прогоны|истори/.test(t)) return say(pid, "ai", "Assessment run history:", { k: "runs" });
      if (/^(?:run assessment|run matrix|start run)$|прогон|прогони|запусти|стенд|матриц/.test(t)) return act.startRun();
      if (/^(?:prepare package|submit package|package|digest)$|пода(й|ть|ча|ем)|пакет/.test(t)) return act.preparePackage();
      if (/\b(?:master|accreditation)\b|мастер|аккредит|выпуск|подпис/.test(t)) return say(pid, "ai", "Accreditation and Master Certificate:", { k: "master" });
      if (/^(?:quota|counters)$|квот|счетчик|клетк/.test(t)) return say(pid, "ai", "Test stand quota:", { k: "counters" });
      if (/^(?:rules|criteria)$|правил|критер|порог/.test(t)) return say(pid, "ai", `Rules for revision ${b.meth.revision}:`, { k: "rules" });
      if (/^(?:documents|files|sources)$|документ|источник|файл/.test(t)) return say(pid, "ai", "Source documents:", { k: "docs" });
      if (/^(?:versions|revisions|compare versions)$|верси|редакц|сравн|диф/.test(t)) return say(pid, "ai", "Methodology revisions:", { k: "versions" });
      return say(pid, "ai", "Use a short command below or connect an MCP assistant. Review assistant proposals here before they apply.", { k: "help" });
    },
    /** Show pending proposals that this browser has not shown yet: from an assistant over MCP or from another browser. */
    announce: (project: string, fresh: Proposal[], shown: Set<string>) => {
      for (const p of fresh) {
        const key = `${project}:${p.id}`;
        if (p.status !== "pending" || shown.has(p.id) || announced.has(key)) continue;
        announced.add(key); // two overlapping polls must not post the same proposal twice
        const mcp = p.proposedBy.startsWith("mcp:");
        say(project, mcp ? "mcp" : "ai", mcp ? `The MCP Assistant suggests editing: ${p.reason}` : `Waiting for a decision: ${p.reason}`, { k: "proposal", id: p.id });
      }
    },
  };
  return act;
}

const PUBLISH_COMMANDS = new Set(["publish", "publish listing", "опубликуй", "опубликуй на сайте", "опубликуй на витрине", "опубликуй на витрину", "опубликовать", "опубликовать на сайте", "выставь на витрину"]);
const UNPUBLISH_COMMANDS = new Set(["unpublish", "unpublish listing", "сними с витрины", "сними с сайта", "сними с публикации", "снять с витрины", "убери с витрины", "убери с сайта"]);

/** Proposals already announced by this tab, set synchronously before posting. */
const announced = new Set<string>();

const EAS_ADDRESS = "0x4200000000000000000000000000000000000021";
const MASTER_SCHEMA = "0xe0eebbfac7ed6842364baab3321401b4c22c0b207f23192a56690c08a8a969a5";
const ZERO = "0x0000000000000000000000000000000000000000";

/** Explain recognized reconciliation results and preserve unknown server messages. */
function reconciliationMessage(msg: string): string {
  if (/No record was written/.test(msg)) return "The record hasn't been created: the signature has expired, nonce hasn't moved. You can sign again.";
  if (/still usable until/.test(msg)) return "The signature remains usable until it expires. Check again after expiry before signing again.";
  if (/behind the signed nonce/.test(msg)) return "Base hasn't caught up with the signature yet.";
  if (/past the signed/.test(msg)) return "Nonce in EAS has moved: this signature won't work anymore, but it might have already written the certificate. Check your records in EAS. If you don't have the certificate, close the attempt and sign again. If you do, write to Licensr: it will be tied to the hash of the transaction.";
  return msg;
}

const MASTER_STATUS_LABEL: Record<string, string> = { signing: "sign-up", submitting: "go to EAS", needs_reconciliation: "Outcome unknown, check it out", failed: "It did not pass, you can sign again", issued: "Issued" };

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [gate, setGate] = useState<Gate>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [issuer, setIssuer] = useState<Issuer | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeId, setActive] = useState<string | null>(null);
  const [b, setB] = useState<Bundle | null>(null);
  const [chat, setChat] = useState<LMsg[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [offlineWhy, setOffline] = useState("");
  const [lastError, setLastError] = useState("");

  const ref = useRef<Live>({ session, activeId, b, busy });
  ref.current.session = session; ref.current.b = b; ref.current.busy = busy;
  // activeId is also written directly by actions (select, boot) so loads started right after see it
  useEffect(() => { ref.current.activeId = activeId; }, [activeId]);
  const memory = useRef(new Map<string, LMsg[]>());
  const seq = useRef({ issued: 0, applied: 0 });
  const runKeys = useRef(new Map<string, string>());
  const lock = useRef({ on: false });
  const listingDraft = useRef(new Map<string, { priceMicros?: number; summary?: string }>());
  const key = session && activeId ? chatKey(session.address, activeId) : null;

  // Chat transcript follows the open project, and picks up appends from other tabs
  useEffect(() => { setChat(key ? (readChat(key).length ? readChat(key) : memory.current.get(key) ?? []) : []); }, [key]);
  useEffect(() => {
    if (!key) return;
    const onStorage = (e: StorageEvent) => { if (e.key === key) setChat(readChat(key)); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);

  /** Messages go to the chat of the project the action started in, not to whatever is open when it finishes. */
  const post = useCallback((project: string | null, msg: LMsg) => {
    const addr = ref.current.session?.address;
    const target = project ?? ref.current.activeId;
    if (!addr || !target) return;
    const k = chatKey(addr, target);
    const next = appendChat(k, msg, memory.current);
    if (target === ref.current.activeId) setChat(next);
  }, []);

  const act = useLiveActions({
    get: () => ref.current, setGate, setSession, setIssuer, setProjects, setActive, setB, post, setBusy, setGrants, setOffline, setLastError,
    seq: seq.current, runKeys: runKeys.current, lock: lock.current, listingDraft: listingDraft.current,
  });
  const actRef = useRef(act);
  actRef.current = act;
  const stable = useMemo(() => new Proxy({} as typeof act, { get: (_t, k) => (actRef.current as Record<string | symbol, unknown>)[k] }), []);

  useEffect(() => { void actRef.current.boot(); }, []);

  // Waiting for an application decision: re-read the issuer
  useEffect(() => {
    if (gate !== "ready" || issuer?.status !== "submitted") return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void actRef.current.pollIssuer(); }, 5000);
    return () => window.clearInterval(t);
  }, [gate, issuer?.status]);

  // Poll the open project: assistant proposals, running matrices, Licensr decisions
  const runningRun = !!b?.runs.some((r) => r.status === "pending" || r.status === "running");
  const masterBusy = !!b?.reviews.some((r) => r.masterStatus === "submitting" || r.status === "accrediting");
  useEffect(() => {
    if (gate !== "ready" || !activeId) return;
    let stop = false;
    let inFlight = false;
    const tick = async () => {
      if (document.visibilityState !== "visible" || inFlight) return;
      inFlight = true;
      try { await poll(); } finally { inFlight = false; }
    };
    const poll = async () => {
      const before = ref.current.b;
      const n = await actRef.current.refresh(activeId);
      if (stop || !n || ref.current.activeId !== activeId || !session) return;
      const k = chatKey(session.address, activeId);
      const shown = new Set((readChat(k).length ? readChat(k) : memory.current.get(k) ?? []).flatMap((m) => (m.card?.k === "proposal" ? [m.card.id] : [])));
      actRef.current.announce(activeId, n.proposals, shown);
      if (!before || before.project.id !== activeId) return;
      for (const r of n.runs) {
        const was = before.runs.find((x) => x.id === r.id);
        if (was && was.status !== r.status && (r.status === "completed" || r.status === "failed")) {
          post(activeId, { id: uid(), from: "stand", at: clock(), text: r.status === "failed" ? `Run failed: ${r.error ?? "test stand error"}.` : r.matches ? "Run complete. All cells matched their expected outcomes. Enter “next” to continue to the package." : "Run complete with mismatches. Open each affected cell to review the evidence.", card: { k: "run", id: r.id } });
        }
      }
      for (const rv of n.reviews) {
        const was = before.reviews.find((x) => x.digest === rv.digest);
        if (was && (was.status !== rv.status || was.masterStatus !== rv.masterStatus)) {
          post(activeId, { id: uid(), from: "licensr", at: clock(), text: `Package ${rv.digest.slice(0, 10)}…: ${REVIEW_LABEL[rv.status] ?? rv.status}${rv.masterStatus === "issued" ? "Master Certificate Released" : ""}.`, card: { k: "master" } });
        }
      }
    };
    void tick();
    const t = window.setInterval(tick, runningRun || masterBusy ? 1500 : 5000);
    return () => { stop = true; window.clearInterval(t); };
  }, [gate, activeId, runningRun, masterBusy, session, post]);

  const value = useMemo(() => ({ gate, session, issuer, projects, activeId, b, chat, busy, grants, offlineWhy, lastError, act: stable }), [gate, session, issuer, projects, activeId, b, chat, busy, grants, offlineWhy, lastError, stable]);
  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>;
}

export function useLive() {
  const c = useContext(LiveCtx);
  if (!c) throw new Error("useLive outside LiveProvider");
  return c;
}

export { RULE_IDS };
