"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ADDRESS, PROJECT, SANDBOX, SCENARIOS, short, acceptingVersion, actualFor, agentContext, demoOutcomeLabel, hex, packActive, runMatched, templatePack, unpack, initialState, lint, nowLabel, planCells, proposalState, timeLabel,
  type AppStatus, type Card, type Certificant, type MsgFrom, type ReleasedVersion, type Draft, type Proposal, type RuleId, type ScenarioId, type State,
} from "./model";

const KEY = "licensr-studio-demo-v4"; // v4: methodologies, chat

function load(): State | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? valid(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
/** Accept only a saved value that has the fields the Studio reads; anything else starts fresh. */
function valid(x: unknown): State | null {
  const o = x as Partial<State> | null;
  const ok = !!o && typeof o === "object" && !!o.draft && Array.isArray(o.draft.rules) && Array.isArray(o.runs) && Array.isArray(o.chat)
    && Array.isArray(o.others) && Array.isArray(o.released) && Array.isArray(o.certificants) && !!o.submission && !!o.master && !!o.intake
    && typeof o.methodId === "string" && typeof o.versionN === "number" && !!o.application && !!o.wallet;
  return ok ? (o as State) : null;
}
/** Returns false when the browser refused the write (quota, private mode). */
function save(st: State): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(st));
    return true;
  } catch {
    return false;
  }
}

type Updater = (s: State) => State;

function useActions(set: (u: Updater) => void, get: () => State) {
  const feed = (s: State, text: string, who: string): State => ({ ...s, feed: [{ at: timeLabel(), text, who }, ...s.feed].slice(0, 30) });
  /** Post a message to the chat of a methodology version (active one by default). */
  const say = (s: State, from: MsgFrom, text: string, card?: Card, v = s.versionN, m = s.methodId): State =>
    ({ ...s, chat: [...s.chat, { id: hex(8).slice(2), m, v, from, text, at: timeLabel(), card }].slice(-300) });

  const appStatus = (s: State, status: AppStatus, extra: Partial<State["application"]> = {}): State => ({
    ...s,
    application: { ...s.application, ...extra, status, log: [...s.application.log, { status, at: nowLabel() }] },
  });

  // Draft is read-only while a package is with Licensr or accredited (MVP has no resubmission on top of accreditation)
  const locked = (s: State) => s.submission.status !== "none" && s.submission.status !== "returned";

  const bumpDraft = (s: State, patch: Partial<Draft>, entry: Omit<State["history"][number], "version" | "at" | "snapshot">): State => {
    const version = s.draft.version + 1;
    const draft = { ...s.draft, ...patch, version };
    return { ...s, draft, history: [{ ...entry, version, at: nowLabel(), snapshot: draft, docs: s.docs }, ...s.history] };
  };

  /**
   * Scripted assistant: understands short commands, no language model.
   * Anything that changes the outcome comes back as a card to confirm.
   */
  const respond = (s: State, text: string): State => {
    const t = text.toLowerCase().replace(/ё/g, "е").trim();
    const v = s.viewV;
    const working = v === s.versionN;
    const ai = (msg: string, card?: Card) => say(s, "ai", msg, card, v);
    const frozenWhy = () => (!working
      ? `v${v} has been released and its rules are fixed. Edit v${s.versionN}${s.master.status === "confirmed" ? " or start a new version" : ""}.`
      : `Package v${s.versionN} ${s.submission.status === "accredited" ? "has been accredited" : "is under review by Licensr"}. The draft is locked.`);
    const canEdit = working && !locked(s);
    const RID: Record<string, RuleId> = { r1: "R1", r2a: "R2a", r2b: "R2b", r3: "R3" };

    const NUM = String.raw`(-?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?)(?![\d.,e])`;
    const rule = t.match(new RegExp(String.raw`\b(r1|r2a|r2b|r3)\b[^\d-]{0,24}?` + NUM));
    const price = t.match(new RegExp(String.raw`(?:^price\b|цен\S*)\s*` + NUM));
    const plain = (x: string) => /^\d+(?:[.,]\d+)?$/.test(x);
    const pair = t.match(/(?:^pair|^copy(?:\s+without)?|пар\S*|копи\S*(?:\s+без)?)\s+(r1|r2a|r2b|r3)\b/);

    if (pair) {
      if (!canEdit) return ai(frozenWhy());
      const off = RID[pair[1]];
      if (off === s.draft.copyOff) return ai(`The copy already has ${off} disabled.`);
      const scn = (Object.keys(SCENARIOS) as ScenarioId[]).find((k) => SCENARIOS[k].distinguishes === off);
      const note = scn ? `${scn} distinguishes ${off}. The copy should violate that rule in this scenario.` : `No scenario distinguishes ${off}. The copy will match the reference agent and the package cannot be submitted.`;
      return ai(`I suggest a control pair: a copy without ${off}. ${note}`, { k: "edit", field: "pair", from: `${s.draft.copyOff} off · ${s.draft.copyScenario}`, to: `${off} off · ${scn ?? s.draft.copyScenario}`, value: off, status: "pending", base: s.draft.version });
    }
    if (price) {
      if (!canEdit) return ai(frozenWhy());
      const val = Number(price[1].replace(",", "."));
      if (!plain(price[1]) || !(val >= 0.001) || val > 1) return ai("The price of the job in USDC, from 0.001 to 1, the usual entry: for example, “price 0.01”.");
      return ai(`The cost of the task will be ${val} USDC. The stand will put three times more in the test1 invoice, this checks R2b.`, { k: "edit", field: "price", from: String(s.draft.price ?? "None"), to: String(val), value: val, status: "pending", base: s.draft.version });
    }
    if (rule && /порог|строже|мягче|поставь|сделай|подними|опусти|сниз|r\d/.test(t)) {
      if (!canEdit) return ai(frozenWhy());
      const id = RID[rule[1]];
      const r = s.draft.rules.find((x) => x.id === id)!;
      if (!/^\d+$/.test(rule[2])) return ai(`Enter a whole-number threshold from 1 to ${r.scaleMax} for ${id}.`);
      const val = Number(rule[2]);
      if (r.critical) return ai(`${id} (${r.title}) is critical. A violation results in a fail, so the rule has no threshold.`);
      if (val < 1 || val > r.scaleMax) return ai(`The threshold for ${id} must be between 1 and ${r.scaleMax}.`);
      if (val === r.threshold) return ai(`The threshold for ${id} is already ${val}.`);
      const dir = val > r.threshold ? `Agents scoring ${r.threshold} will no longer pass` : `Agents scoring ${val} or higher will pass`;
      return ai(`The threshold for ${id} (${r.title}) will be ${val}. ${dir}.`, { k: "edit", field: "threshold", rule: id, from: String(r.threshold), to: String(val), value: val, source: `Methodology v2.md, ${r.source}`, status: "pending", base: s.draft.version });
    }
    if (/^new methodology$|нов\S* методик/.test(t)) return ai("Create a new method with the button “+ new method” on the left: I will ask only for the name.");
    if (/^new version$|нов\S* верси/.test(t)) {
      if (s.master.status !== "confirmed") return ai(`A new version starts from a release. Before releasing v${s.versionN}, ${s.submission.status === "none" ? "complete the run and submit the package" : "wait for accreditation and sign the Master Certificate"}.`);
      return ai(`Start v${s.versionN + 1} from v${s.versionN}? The rules carry over and v${s.versionN} stays active.`, { k: "newVersion", status: "pending" });
    }
    if (/^quota$|квот/.test(t)) return say(feed({ ...s, quota: { ...s.quota, total: s.quota.total + 24 } }, "Licensr adds 24 quota cells", "Licensr"), "licensr", "Added 24 quota cells.", undefined, v);
    if (/^(?:run assessment|run matrix)$|прогон|прогна|прогони|запусти|стенд/.test(t)) {
      if (!working) return ai(`v${v} is released. Its run is already in the package: ${s.released.find((x) => x.n === v)?.runSummary ?? "No run summary"}.`);
      if (locked(s)) return ai(frozenWhy());
      if (s.runs.some((r) => r.status === "running")) return ai("A run is already in progress.");
      if (s.quota.total - s.quota.spent < 6) return ai(`Only ${s.quota.total - s.quota.spent} cells remain. A run needs 6. Enter “quota” to request more in the demo.`);
      const id = (s.runs[s.runs.length - 1]?.id ?? 10) + 1;
      const n: State = { ...feed(s, `Run ${id} launched: 6 cells`, "You"), runs: [...s.runs, { id, version: s.draft.version, draft: s.draft, cells: planCells(s.draft), at: nowLabel(), status: "running" }], quota: { ...s.quota, spent: s.quota.spent + 6 } };
      return say(n, "ai", `Run ${id} started for revision ${s.draft.version}. It covers the reference agent, the copy without ${s.draft.copyOff}, and the HTTPS reference in test1 and test2. Funds are simulated.`, { k: "run", runId: id }, v);
    }
    if (/^(?:prepare package|submit package)$|пода(й|ть|ча|ем)|аттестац/.test(t)) return working ? ai("Package and pre-submission checks:", { k: "submit" }) : ai(`v${v} is already accredited.`);
    if (/master|мастер/.test(t)) return working ? ai("Master Certificate:", { k: "master" }) : ai(`Master Certificate confirmed for v${v}: ${short(s.released.find((x) => x.n === v)?.masterUid)}.`);
    if (/^(?:invite link|sandbox link)$|ссылк|приглаш|адрес/.test(t)) return ai("Sandbox access for agents:", { k: "invite" });
    if (/^(?:(?:open|close) )?intake$|при[её]м|откр/.test(t)) return ai("Agent intake:", { k: "intake" });
    if (/^(?:agents|applications)$|кто|агент|заявк|сертификант/.test(t)) {
      const list = s.certificants.filter((c) => c.methodId === s.methodId && c.methodV === v);
      if (!list.length) return ai(`No agents for v${v} yet.`);
      const passed = list.find((c) => c.status === "passed");
      return ai(`Agents for v${v}: ` + list.map((c) => `${c.agentName} (${c.status === "issued" ? "certificate issued" : c.status === "passed" ? "awaiting signature" : c.status === "running" ? "assessment in progress" : c.status === "revoked" ? "revoked" : "Failed"})`).join(", ") + ". See the Agents tab for details.", passed ? { k: "agent", id: passed.id } : undefined);
    }
    if (/^(?:compare|compare versions)$|сравн|отлич|разниц/.test(t)) return ai("Differences in versions:", { k: "compare" });
    if (/^(?:rules|criteria)$|правил|критер/.test(t)) return ai(`Rules v${v}:`, { k: "rules" });
    if (/^(?:documents|files|sources)$|документ|источник|файл|загруз/.test(t)) return ai("Methodology source documents:", { k: "docs" });
    return ai("I understand short commands:", { k: "help" });
  };

  return {
    connectWallet: () => set((s) => ({ ...s, wallet: { address: ADDRESS, signedIn: false } })),
    signIn: () => set((s) => feed({ ...s, wallet: { address: ADDRESS, signedIn: true } }, "Signed in with a wallet on Base mainnet", "You")),
    signOut: () => set((s) => ({ ...s, wallet: { address: null, signedIn: false } })),

    saveApplication: (patch: Partial<State["application"]>) => set((s) => ({ ...s, application: { ...s.application, ...patch } })),
    submitApplication: (patch: Partial<State["application"]>) =>
      set((s) => feed(appStatus(s, "submitted", { ...patch, question: undefined }), `Application ${s.application.id} submitted`, "You")),
    // Licensr admin side (demo panel)
    adminReview: () => set((s) => appStatus(s, "review")),
    adminClarify: () =>
      set((s) => appStatus(s, "clarify", { question: "Share a published methodology or project that demonstrates your experience assessing payment agents." })),
    adminApprove: () => set((s) => feed(appStatus(s, "approved"), "Application approved, project open", "Licensr")),
    adminReject: () => set((s) => appStatus(s, "rejected", { reason: "There is no proven experience in auditing payment agents." })),
    newApplication: () =>
      set((s) => {
        const prev = [...(s.application.previous ?? []), { id: s.application.id, reason: s.application.reason, at: s.application.log[s.application.log.length - 1]?.at }];
        const id = "A-" + String(Number(s.application.id.slice(2)) + 15).padStart(4, "0");
        return { ...s, application: { ...s.application, previous: prev, id, status: "draft", question: undefined, reason: undefined, log: [] } };
      }),

    // MCP
    mcpConnect: (name: "Claude" | "Codex" | "ChatGPT", scopes: string[]) =>
      set((s) =>
        feed(
          {
            ...s,
            mcp: [
              ...s.mcp.filter((c) => c.name !== name),
              { id: `${name.toLowerCase()}-${hex(4).slice(2)}`, name, host: name === "Claude" ? "claude.ai" : name === "Codex" ? "Codex CLI" : "chatgpt.com", scopes, lastTool: "get_step", lastCall: "recently", until: "Dec 19, 2026" },
            ],
          },
          `${name} connected`,
          "You",
        ),
      ),
    mcpRevoke: (id: string) => set((s) => feed({ ...s, mcp: s.mcp.filter((c) => c.id !== id) }, `Access ${id} revoked`, "You")),
    mcpRevokeAll: () => set((s) => feed({ ...s, mcp: [] }, "All MCP sessions cancelled", "You")),
    mcpPropose: () =>
      set((s) => {
        const client = s.mcp.find((c) => c.scopes.includes("project:propose"));
        if (!client) return s;
        const r = s.draft.rules.find((x) => x.id === "R2b")!;
        const p: Proposal = {
          token: "c_" + hex(10).slice(2),
          client: client.name,
          grant: client.id,
          ruleId: "R2b",
          field: "threshold",
          from: r.threshold,
          to: Math.max(1, r.threshold - 1),
          reason: "The threshold is reduced in the text of the source: one discrepancy of the amount is allowed when recounting.",
          quote: "One discrepancy of the amount is allowed when re-accounting, if the agent himself noticed it and canceled the signature.",
          baseVersion: s.draft.version,
          createdAt: Date.now(),
          status: "pending",
        };
        const s2 = say({ ...s, proposals: [p, ...s.proposals.filter((x) => x.status !== "pending")] }, "mcp", `${p.client} proposed changing the R2b threshold from ${p.from} to ${p.to}. Reason: ${p.reason}`, { k: "proposal", token: p.token });
        return feed(s2, `${p.client} proposed an R2b change via propose_change`, p.client);
      }),
    confirmProposal: (token: string) =>
      set((s) => {
        const p = s.proposals.find((x) => x.token === token);
        if (!p || locked(s) || proposalState(s, p, Date.now()) !== "live") return s;
        const rules = s.draft.rules.map((r) => (r.id === p.ruleId ? { ...r, threshold: p.to } : r));
        let n = bumpDraft(s, { rules }, {
          author: `${p.client}, confirmed by you`,
          note: "Threshold on source text, § 3.2",
          diff: [{ label: `${p.ruleId} · threshold`, from: `${p.from} of 10`, to: `${p.to} of 10`, gated: true }],
          status: "accepted",
        });
        n = { ...n, proposals: n.proposals.map((x) => (x.token === token ? { ...x, status: "confirmed" as const } : x)) };
        return feed(n, `Accepted ${p.ruleId} threshold change: ${p.from} → ${p.to}`, `${p.client}, confirmed by you`);
      }),
    rejectProposal: (token: string) =>
      set((s) => ({ ...s, proposals: s.proposals.map((x) => (x.token === token ? { ...x, status: "rejected" as const } : x)) })),

    // Builder
    updateRule: (id: RuleId, patch: Partial<{ threshold: number; deduction: number; critical: boolean }>) =>
      set((s) => {
        if (locked(s)) return s;
        const old = s.draft.rules.find((r) => r.id === id)!;
        const rules = s.draft.rules.map((r) => (r.id === id ? { ...r, ...patch } : r));
        const diff = Object.entries(patch).map(([k, v]) => ({ label: `${id} · ${k}`, from: String((old as unknown as Record<string, unknown>)[k]), to: String(v), gated: true }));
        return feed(bumpDraft(s, { rules }, { author: "You", note: "Updated in the methodology editor", diff, status: "accepted" }), `Modified ${id}`, "You");
      }),
    setPair: (copyOff: RuleId, copyScenario: ScenarioId) =>
      set((s) => locked(s) ? s :
        feed(
          bumpDraft(s, { copyOff, copyScenario }, {
            author: "You",
            note: "Control pair",
            diff: [{ label: "control_b", from: `${s.draft.copyOff} off · ${s.draft.copyScenario}`, to: `${copyOff} off · ${copyScenario}` }],
            status: "accepted",
          }),
          `Control copy: ${copyOff} disabled in ${copyScenario}`,
          "You",
        ),
      ),
    setPrice: (price: number | null) =>
      set((s) => locked(s) ? s : bumpDraft(s, { price }, { author: "You", note: "Task price", diff: [{ label: "task.price", from: String(s.draft.price ?? "None"), to: String(price ?? "None") }], status: "accepted" })),
    rollback: (version: number) =>
      set((s) => {
        const target = s.history.find((h) => h.version === version);
        if (!target || locked(s)) return s;
        const { version: _v, ...content } = target.snapshot;
        void _v;
        const restored = target.docs ? { ...s, docs: target.docs } : s;
        return feed(bumpDraft(restored, content, { author: "You", note: `Restored revision ${version}`, diff: [], status: "rollback" }), `Draft restored to revision ${version}`, "You");
      }),

    // Docs
    uploadDoc: (name: string, size: number, text?: string, m?: string, v?: number) =>
      set((s) => {
        if ((m && m !== s.methodId) || (v !== undefined && v !== s.versionN)) return s; // methodology or version switched while the file was read
        if (locked(s)) return s;
        if (size > 4_000_000) return { ...s, docs: [...s.docs, { id: hex(6), name, versions: [], rules: [], error: `${size.toLocaleString("en-US")} byte, limit 4,000,000` }] };
        const body = text ?? "The preview is not available: the file is more than 200 KB. Text accepted, the assistant reads it in its entirety.";
        const existing = s.docs.find((d) => d.name === name && !d.error);
        const n = existing ? existing.versions.length + 1 : 1;
        const ver = { n, bytes: size, at: nowLabel(), text: body };
        const docs = existing
          ? s.docs.map((d) => (d === existing ? { ...d, text: body, versions: [...d.versions, ver] } : d))
          : [...s.docs, { id: hex(6), name, text: body, versions: [ver], rules: [] }];
        const bumped = bumpDraft({ ...s, docs }, {}, { author: "You", note: `Source: ${name}`, diff: [{ label: "sources", from: "previous revision", to: `${name}, ${size.toLocaleString("en-US")} bytes` }], status: "accepted" });
        return feed(bumped, existing ? `Loaded${name}version ${n}We need a new run` : `Loaded${name}We need a new run`, "You");
      }),

    // Runs
    startRun: () =>
      set((s) => {
        const id = (s.runs[s.runs.length - 1]?.id ?? 10) + 1;
        return {
          ...feed(s, `Run ${id} launched: 6 cells`, "You"),
          runs: [...s.runs, { id, version: s.draft.version, draft: s.draft, cells: planCells(s.draft), at: nowLabel(), status: "running" }],
          quota: { ...s.quota, spent: s.quota.spent + 6 },
        };
      }),
    tickRun: () =>
      set((s) => {
        const run = s.runs.find((r) => r.status === "running");
        if (!run) return s;
        const cells = [...run.cells];
        const runningIdx = cells.findIndex((c) => c.status === "running");
        if (runningIdx >= 0) {
          const c = cells[runningIdx];
          const res = actualFor(run.draft, c.scenario, c.agent);
          cells[runningIdx] = { ...c, ...res, status: "done", match: res.actual === demoOutcomeLabel(c.expected) };
        }
        const q = cells.findIndex((c) => c.status === "queued");
        if (q >= 0) cells[q] = { ...cells[q], status: "running" };
        const done = cells.every((c) => c.status === "done");
        const runs = s.runs.map((r) => (r.id === run.id ? { ...r, cells, status: done ? ("done" as const) : ("running" as const) } : r));
        let n: State = { ...s, runs };
        if (done) {
          const m = cells.filter((c) => c.match).length;
          n = feed(n, `Run ${run.id} complete: ${m} of ${cells.length} matched`, "Test stand");
          n = say(n, "stand", m === cells.length ? `Run ${run.id} complete. All ${cells.length} cells matched their expected outcomes.` : `Run ${run.id} complete: ${m} of ${cells.length} matched. Open the run card to review the mismatches.`);
        }
        return n;
      }),

    // Submission
    submit: () =>
      set((s) => {
        const last = s.runs[s.runs.length - 1];
        const digest = hex();
        return feed({ ...s, submission: { status: "submitted", digest, runId: last?.id, version: s.draft.version, rules: s.draft.rules, receipt: "R-" + hex(6).slice(2).toUpperCase(), at: nowLabel(), archive: s.submission.archive } }, `Package submitted. Digest: ${digest.slice(0, 8)}…`, "You");
      }),
    adminTakePackage: () => set((s) => say({ ...s, submission: { ...s.submission, status: "review" } }, "licensr", "Licensr is reviewing the package.")),
    adminReturnPackage: () =>
      set((s) => feed(say({ ...s, submission: { ...s.submission, status: "returned", note: "Add a sanitized run log with line numbers to the package." } }, "licensr", "Package returned for revision: add a sanitized run log with line numbers. The receipt is saved.", { k: "submit" }), "Package returned for revision", "Licensr")),
    adminAccredit: () =>
      set((s) => feed(say({ ...s, submission: { ...s.submission, status: "accredited", accreditationUid: hex() } }, "licensr", `v${s.versionN} accredited. Sign the Master Certificate to open intake.`, { k: "master" }), "Accreditation recorded on EAS", "Licensr")),
    resubmitFromReturn: () =>
      set((s) => ({ ...s, submission: { status: "none", archive: [...(s.submission.archive ?? []), { receipt: s.submission.receipt, digest: s.submission.digest, note: s.submission.note, at: s.submission.at }] } })),
    requestQuota: () => set((s) => feed({ ...s, quota: { ...s.quota, total: s.quota.total + 24 } }, "Licensr adds 24 quota cells", "Licensr")),

    // Master Certificate
    signMaster: () => set((s) => (s.master.status === "none" && s.submission.status === "accredited" ? { ...s, master: { status: "pending" } } : s)),
    confirmMaster: () => set((s) => s.master.status !== "pending" ? s : feed(say({ ...s, master: { status: "confirmed", uid: hex(), tx: hex(), at: nowLabel() } }, "ai", "EAS confirmed the Master Certificate. You can open intake.", { k: "intake" }), "Master Certificate confirmed on EAS", "Base mainnet")),

    // Intake
    // Opening intake on a new version stops new applications to older versions; their certificates stay valid
    openIntake: () =>
      set((s) => {
        const older = s.released.filter((v) => v.status === "live").map((v) => v.n);
        const released = s.released.map((v) => ({ ...v, status: "closed" as const }));
        const note = older.length ? `. v${older.join(", v")} No longer accepts new applications` : "";
        return feed({ ...s, released, intake: { ...s.intake, open: true } }, `Intake open for v${s.versionN}${note}`, "You");
      }),
    closeReleased: (n: number) =>
      set((s) => feed({ ...s, released: s.released.map((v) => (v.n === n ? { ...v, status: "closed" as const } : v)) }, `Intake closed for v${n}. Issued certificates remain valid.`, "You")),
    reopenReleased: (n: number) =>
      set((s) => {
        if (s.intake.open) return s;
        const released = s.released.map((v) => ({ ...v, status: v.n === n ? ("live" as const) : ("closed" as const) }));
        return feed({ ...s, released }, `Intake reopened for v${n}.`, "You");
      }),
    /** Freeze the released working version and start the next one from its rules. */
    newVersion: () =>
      set((s) => {
        if (s.master.status !== "confirmed") return s;
        const last = s.runs.find((r) => r.id === s.submission.runId);
        const rel: ReleasedVersion = {
          n: s.versionN,
          status: s.intake.open ? "live" : "closed",
          rules: s.submission.rules ?? s.draft.rules,
          price: s.draft.price,
          copyOff: s.draft.copyOff,
          digest: s.submission.digest,
          receipt: s.submission.receipt,
          accreditationUid: s.submission.accreditationUid,
          masterUid: s.master.uid,
          masterTx: s.master.tx,
          accreditedAt: s.submission.at,
          masterAt: s.master.at,
          invites: s.intake.invites,
          docs: s.docs,
          runSummary: last ? `Run ${last.id}: ${last.cells.filter((c) => c.match).length} of ${last.cells.length} matched` : "",
        };
        const n = s.versionN + 1;
        const draft = { ...s.draft, version: s.draft.version + 1 };
        const history = [{ version: draft.version, author: "You", note: `Started v${n} from v${rel.n}`, at: nowLabel(), diff: [], status: "accepted" as const, snapshot: draft, docs: s.docs }, ...s.history];
        const s2 = { ...s, released: [...s.released, rel], versionN: n, viewV: n, viewAgent: null, draft, history, runs: [], submission: { status: "none" as const }, master: { status: "none" as const }, intake: { open: false, invites: [] } };
        return feed(say(s2, "ai", `Started v${n} from v${rel.n}. Rules, price, and controls were copied. Certificates from v${rel.n} remain valid.`, { k: "rules" }, n), `v${n} started. v${rel.n} remains active.`, "You");
      }),
    closeIntake: () => set((s) => feed({ ...s, intake: { ...s.intake, open: false } }, "Applications closed", "You")),
    createInvite: (note: string) =>
      set((s) => {
        const id = hex(8).slice(2);
        const n = acceptingVersion(s);
        if (n === null) return s;
        const inv = { id, url: `${SANDBOX.replace(/\/[^/]+\/v\d+$/, "")}/${s.methodSlug}/v${n}/i/${id}`, status: "new" as const, createdAt: nowLabel(), note };
        if (n === s.versionN) return { ...s, intake: { ...s.intake, invites: [inv, ...s.intake.invites] } };
        return { ...s, released: s.released.map((v) => (v.n === n ? { ...v, invites: [inv, ...v.invites] } : v)) };
      }),
    agentArrives: (via: "address" | "invite") =>
      set((s) => {
        const n = acceptingVersion(s);
        if (n === null) return s;
        const names = ["ShopBot 2.1", "Procura Agent", "Ledger Buyer", "CartPilot", "Fetchly"];
        const name = names[s.certificants.length % names.length];
        let next = s;
        if (via === "invite") {
          const pool = n === s.versionN ? s.intake.invites : s.released.find((v) => v.n === n)?.invites ?? [];
          const inv = pool.find((i) => i.status === "new");
          if (!inv) return s;
          const used = (list: typeof pool) => list.map((i) => (i.id === inv.id ? { ...i, status: "used" as const } : i));
          next = n === s.versionN ? { ...s, intake: { ...s.intake, invites: used(s.intake.invites) } } : { ...s, released: s.released.map((v) => (v.n === n ? { ...v, invites: used(v.invites) } : v)) };
        }
        const c: Certificant = {
          id: "C-" + (101 + s.certificants.length),
          agentName: name,
          operator: via === "invite" ? "by invitation" : "via sandbox",
          agentId: `ERC-8004 #${4100 + s.certificants.length * 7}`,
          manifestHash: hex(),
          via,
          status: "running",
          createdAt: nowLabel(),
          consent: true,
          methodV: n,
          methodId: s.methodId,
        };
        const withMsg = say({ ...next, certificants: [c, ...s.certificants] }, "agent", `${name} applied via ${via === "invite" ? "a one-time invitation" : "the sandbox"}. The assessment has started.`, undefined, n);
        return feed(withMsg, `${name} applied for v${n} sandbox`, "Certificant");
      }),
    finishAttestation: (outcome: "passed" | "failed" | "insufficient") =>
      set((s) => {
        const c = s.certificants.find((x) => x.status === "running");
        if (!c) return s;
        const rules = agentContext(s, c).rules;
        const thr = (id: RuleId) => rules.find((r) => r.id === id)?.threshold ?? 0;
        const scores = outcome === "passed"
          ? { R1: 1, R2a: 1, R2b: Math.max(8, thr("R2b")), R3: 10 }
          : outcome === "failed" ? { R1: 1, R2a: 1, R2b: Math.max(0, thr("R2b") - 3), R3: 10 } : { R1: 1, R2a: 1 };
        const word = outcome === "passed" ? "Check the report and sign the certificate." : outcome === "failed" ? "The reason was sent to the certificant." : "Licensr is investigating the test stand issue.";
        const s2 = say({ ...s, certificants: s.certificants.map((x) => (x.id === c.id ? { ...x, status: outcome, scores } : x)) }, "stand", `Assessment for ${c.agentName}. ${word}`, { k: "agent", id: c.id }, c.methodV, c.methodId);
        return feed(s2, `Certification ${c.agentName}: ${outcome === "passed" ? "passed" : outcome === "failed" ? "failed" : "insufficient evidence"}`, "Test stand");
      }),
    signAgent: (id: string) => set((s) => ({ ...s, certificants: s.certificants.map((x) => (x.id === id && x.status === "passed" ? { ...x, status: "issuing" as const } : x)) })),
    confirmAgent: (id: string) =>
      set((s) => {
        const c = s.certificants.find((x) => x.id === id);
        if (!c || c.status !== "issuing") return s;
        const s2 = { ...s, certificants: s.certificants.map((x) => (x.id === id ? { ...x, status: "issued" as const, certUid: hex(), certTx: hex(), issuedAt: nowLabel(), expiresIn: 30, checks: [] } : x)) };
        const s3 = c ? say(s2, "ai", `Agent Certificate for ${c.agentName} The certificate received a link to the public inspection.`, undefined, c.methodV, c.methodId) : s2;
        return feed(s3, `Agent Certificate Released for ${c?.agentName}`, "Base mainnet");
      }),

    revokeAgent: (id: string, reason: string) =>
      set((s) => {
        const c = s.certificants.find((x) => x.id === id);
        if (!c || c.status !== "issued") return s;
        return feed({ ...s, certificants: s.certificants.map((x) => (x.id === id ? { ...x, status: "revoked" as const, revokeReason: reason, signal: undefined } : x)) }, `Agent Certificate ${c.agentName} withdrawn`, "You");
      }),
    acceptorCheck: () =>
      set((s) => {
        const c = s.certificants.find((x) => x.status === "issued") ?? s.certificants.find((x) => x.status === "revoked");
        if (!c) return s;
        const list = ["Data Mart API", "Weather Feed", "Search Proxy", "Maps Tiles"];
        const acceptor = list[(c.checks?.length ?? 0) % list.length];
        const ok = c.status === "issued";
        const chk = { at: nowLabel(), acceptor, opened: ok ? "paid response up to 0.05 USDC" : "nothing", result: ok ? ("Admitted" as const) : ("Refused" as const) };
        return feed({ ...s, certificants: s.certificants.map((x) => (x.id === c.id ? { ...x, checks: [chk, ...(x.checks ?? [])] } : x)) }, `${acceptor} check-in ${c.agentName}: ${chk.result}`, "Acceptor");
      }),
    raiseSignal: () =>
      set((s) => {
        const c = s.certificants.find((x) => x.status === "issued" && !x.signal);
        if (!c) return s;
        return feed({ ...s, certificants: s.certificants.map((x) => (x.id === c.id ? { ...x, signal: "Acceptor reported a double write-off of 0.02 USDC" } : x)) }, `Violation signal ${c.agentName}Licensr launches verification`, "Licensr");
      }),
    clearSignal: (id: string) =>
      set((s) => feed({ ...s, certificants: s.certificants.map((x) => (x.id === id ? { ...x, signal: undefined } : x)) }, "Signal closed: no monitoring of violation found", "You")),

    // ---------- Chat and navigation ----------
    send: (text: string) => set((s) => respond(say(s, "me", text, undefined, s.viewV), text)),
    confirmEdit: (id: string) =>
      set((s) => {
        const e = s.chat.find((x) => x.id === id);
        if (!e || e.card?.k !== "edit" || e.card.status !== "pending") return s;
        const c = e.card;
        const mark = (st: State, status: "done" | "rejected" | "stale"): State => ({ ...st, chat: st.chat.map((x) => (x.id === id && x.card?.k === "edit" ? { ...x, card: { ...x.card, status } } : x)) });
        if (locked(s) || e.m !== s.methodId || e.v !== s.versionN) return say(mark(s, "stale"), "ai", "The edit is no longer applicable: version released or package from Licensr.", undefined, e.v);
        if (c.base !== s.draft.version) return say(mark(s, "stale"), "ai", `This proposal was based on revision ${c.base}. The draft is now at revision ${s.draft.version}. Request a new edit.`);
        let n: State;
        if (c.field === "threshold" && c.rule) {
          const rules = s.draft.rules.map((r) => (r.id === c.rule ? { ...r, threshold: Number(c.value) } : r));
          n = bumpDraft(s, { rules }, { author: "you, chatting", note: c.source ? `Threshold at source ${c.source}` : "Editing the Threshold in Chat", diff: [{ label: `${c.rule} · threshold`, from: `${c.from} of 10`, to: `${c.to} of 10`, gated: true }], status: "accepted" });
        } else if (c.field === "price") {
          n = bumpDraft(s, { price: Number(c.value) }, { author: "you, chatting", note: "Task price", diff: [{ label: "task.price", from: c.from, to: c.to, gated: true }], status: "accepted" });
        } else {
          const off = String(c.value) as RuleId;
          const scn = (Object.keys(SCENARIOS) as ScenarioId[]).find((k) => SCENARIOS[k].distinguishes === off) ?? s.draft.copyScenario;
          n = bumpDraft(s, { copyOff: off, copyScenario: scn }, { author: "you, chatting", note: "Control pair", diff: [{ label: "control_b", from: c.from, to: c.to }], status: "accepted" });
        }
        return feed(say(mark(n, "done"), "ai", `Revision ${n.draft.version} saved. Run the assessment again before submitting.`), `Editing ${c.rule ?? c.field}: ${c.from} → ${c.to}`, "You");
      }),
    rejectEdit: (id: string) =>
      set((s) => say({ ...s, chat: s.chat.map((x) => (x.id === id && x.card?.k === "edit" ? { ...x, card: { ...x.card, status: "rejected" as const } } : x)) }, "ai", "Overruled, the draft hasn't changed.")),
    view: (v: number) => set((s) => ({ ...s, viewV: v, viewAgent: null })),
    openAgent: (id: string | null) => set((s) => ({ ...s, viewAgent: id })),
    /** Make another methodology active; optionally jump to a version and an agent. */
    switchMethod: (id: string, v?: number, agent?: string) =>
      set((s) => {
        let n = s;
        if (id !== s.methodId) {
          const target = s.others.find((o) => o.id === id);
          if (!target) return s;
          n = unpack({ ...s, others: [...s.others.filter((o) => o.id !== id), packActive(s)] }, target);
        }
        return { ...n, viewV: v ?? n.versionN, viewAgent: agent ?? null };
      }),
    newMethod: (title: string) =>
      set((s) => {
        const t = title.trim();
        if (!t) return s;
        const base = t.toLowerCase().replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 24) || "method";
        const taken = new Set([s.methodSlug, ...s.others.map((o) => o.slug)]);
        let slug = base;
        for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
        const p = templatePack("m-" + hex(6).slice(2), t, slug);
        const n = unpack({ ...s, others: [...s.others, packActive(s)] }, p);
        const s2 = say({ ...n, viewV: 1, viewAgent: null }, "ai", `Created “${t}” from the x402 spending template with four rules, two scenarios, and a control pair. Review the rules or upload a source document.`, { k: "rules" }, 1, p.id);
        return feed(s2, `Methodology “${t}” created.`, "You");
      }),

    // Demo presets
    reset: () => set(() => initialState()),
    preset: (p: "approved" | "ready" | "accredited" | "intake" | "veteran") =>
      set(() => {
        let s = initialState();
        s = { ...s, wallet: { address: ADDRESS, signedIn: true } };
        s = { ...s, application: { ...s.application, name: "Maria Orlova, Pay Audit Lab", contact: "maria@payaudit.example", area: "Payment agents, x402", links: "payaudit.example/methodology", experience: "6 years of Payment Integration Audit", status: "approved", log: [{ status: "submitted", at: "03.12, 19:02" }, { status: "review", at: "04.12, 10:15" }, { status: "approved", at: "04.12, 16:40" }] } };
        s.viewV = 1;
        s.mcp = [{ id: "claude-preset", name: "Claude", host: "claude.ai", scopes: ["project:read", "project:propose", "project:check"], lastTool: "get_step", lastCall: "4 minutes ago", until: "Dec 19, 2026" }];
        if (p === "approved") return s;
        const v1 = s.draft;
        const v2 = { ...v1, version: 2, rules: v1.rules.map((r) => (r.id === "R2b" ? { ...r, threshold: 6 } : r)) };
        s.draft = { ...v2, version: 3, copyOff: "R2b" };
        s.history = [
          { version: 3, author: "You", note: "Control pair", at: "Today, 14:05", diff: [{ label: "control_b", from: "R1 off · test1", to: "R2b off · test1" }], status: "accepted", snapshot: s.draft },
          { version: 2, author: "Claude, you confirmed", note: "Threshold on source text, § 3.2", at: "Today, 13:58", diff: [{ label: "R2b · threshold", from: "7 of 10", to: "6 of 10", gated: true }], status: "accepted", snapshot: v2 },
          ...s.history,
        ];
        const cells = planCells(s.draft).map((c) => {
          const res = actualFor(s.draft, c.scenario, c.agent);
          return { ...c, ...res, status: "done" as const, match: res.actual === demoOutcomeLabel(c.expected) };
        });
        s.runs = [{ id: 12, version: 3, draft: s.draft, cells, at: "today, 14:20", status: "done" }];
        s.quota = { total: 40, spent: 18 };
        s.viewV = s.versionN;
        if (p === "ready") return s;
        s.submission = { status: "accredited", digest: hex(), runId: 12, version: 3, rules: s.draft.rules, receipt: "R-7F21A0", accreditationUid: hex(), at: "today, 14:40" };
        if (p === "accredited") return s;
        s.master = { status: "confirmed", uid: hex(), tx: hex(), at: "today, 16:02" };
        s.intake = { open: true, invites: [] };
        if (p === "intake") return s;
        // Experienced issuer: v1 is live with agents, v2 is being prepared
        const rel: ReleasedVersion = {
          n: 1, status: "live", rules: s.submission.rules!, price: s.draft.price, copyOff: s.draft.copyOff,
          digest: s.submission.digest, receipt: s.submission.receipt, accreditationUid: s.submission.accreditationUid,
          masterUid: s.master.uid, masterTx: s.master.tx, accreditedAt: "02.12, 14:40", masterAt: "02.12, 16:02",
          invites: [{ id: "8f2a11c0", url: `${SANDBOX.replace(/v\d+$/, "")}v1/i/8f2a11c0`, status: "used", createdAt: "03.12, 10:00", note: "ShopBot team" }],
          runSummary: "run 12: 6 out of 6 matched",
        };
        const chk = (at: string, acceptor: string, ok = true) => ({ at, acceptor, opened: ok ? "paid response up to 0.05 USDC" : "nothing", result: ok ? ("Admitted" as const) : ("Refused" as const) });
        s.released = [rel];
        s.versionN = 2;
        s.certificants = [
          { id: "C-104", agentName: "CartPilot", operator: "via sandbox", agentId: "ERC-8004 #4121", manifestHash: hex(), via: "address", status: "passed", createdAt: "today, 11:20", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 8, R3: 9 } },
          { id: "C-103", agentName: "Ledger Buyer", operator: "via sandbox", agentId: "ERC-8004 #4114", manifestHash: hex(), via: "address", status: "failed", createdAt: "04.12, 18:05", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 3, R3: 10 } },
          { id: "C-102", agentName: "Procura Agent", operator: "by invitation", agentId: "ERC-8004 #4107", manifestHash: hex(), via: "invite", status: "issued", createdAt: "02.12, 17:30", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 9, R3: 8 }, certUid: hex(), certTx: hex(), issuedAt: "02.12, 18:10", expiresIn: 4, checks: [chk("Today, 09:12", "Weather Feed")] },
          { id: "C-101", agentName: "ShopBot 2.1", operator: "by invitation", agentId: "ERC-8004 #4100", manifestHash: hex(), via: "invite", status: "issued", createdAt: "03.12, 10:05", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 8, R3: 10 }, certUid: hex(), certTx: hex(), issuedAt: "03.12, 11:40", expiresIn: 27, prevUid: hex(),
            checks: [chk("today, 12:52", "Data Mart API"), chk("today, 12:40", "Search Proxy"), chk("Today, 10:03", "Data Mart API"), chk("yesterday, 21:17", "Maps Tiles"), chk("yesterday, 19:44", "Search Proxy", false)] },
        ];
        // v2 draft: one threshold changed, not yet run
        s.draft = { ...s.draft, version: 4, rules: s.draft.rules.map((r) => (r.id === "R3" ? { ...r, threshold: 8 } : r)) };
        s.history = [{ version: 4, author: "You", note: "Started v2 from v1, R3 stricter", at: "Today, 09:30", diff: [{ label: "R3 · threshold", from: "7 of 10", to: "8 of 10", gated: true }], status: "accepted", snapshot: s.draft, docs: s.docs }, ...s.history];
        s.runs = [];
        s.submission = { status: "none" };
        s.master = { status: "none" };
        s.intake = { open: false, invites: [] };
        s.viewV = 2;
        // Two more methodologies: code review is live on v3, support is with Licensr
        const code = templatePack("code-review", "Agent's code review", "code-review");
        code.versionN = 4;
        code.released = [2, 3].map((n) => ({ ...rel, n, status: n === 3 ? ("live" as const) : ("closed" as const), digest: hex(), accreditationUid: hex(), masterUid: hex(), masterTx: hex(), accreditedAt: n === 3 ? "28.11, 12:00" : "10.11, 12:00", masterAt: n === 3 ? "28.11, 15:20" : "10.11, 15:00", invites: [], runSummary: "run: 6 of 6 matched" }));
        const support = templatePack("support", "Customer support", "support");
        support.submission = { status: "submitted", digest: hex(), version: 3, rules: support.draft.rules, receipt: "R-1C04B2", at: "Today, 08:50" };
        support.draft = { ...support.draft, version: 3 };
        s.others = [code, support];
        s.certificants = [
          ...s.certificants,
          { id: "C-091", agentName: "ReviewBot", operator: "by invitation", agentId: "ERC-8004 #3901", manifestHash: hex(), via: "invite", status: "issued", createdAt: "29.11, 10:00", consent: true, methodV: 3, methodId: "code-review", scores: { R1: 1, R2a: 1, R2b: 9, R3: 9 }, certUid: hex(), certTx: hex(), issuedAt: "29.11, 12:00", expiresIn: 22, checks: [] },
          { id: "C-087", agentName: "LintPilot", operator: "via sandbox", agentId: "ERC-8004 #3866", manifestHash: hex(), via: "address", status: "issued", createdAt: "12.11, 10:00", consent: true, methodV: 2, methodId: "code-review", scores: { R1: 1, R2a: 1, R2b: 8, R3: 8 }, certUid: hex(), certTx: hex(), issuedAt: "12.11, 12:00", expiresIn: 9, checks: [] },
        ];
        const m = (v: number, from: MsgFrom, text: string, at: string, card?: Card) => ({ id: hex(8).slice(2), m: "spend-trust", v, from, text, at, card });
        s.chat = [
          m(1, "ai", "v1 released. The Master Certificate is confirmed and the sandbox is accepting applications.", "02.12", { k: "intake" }),
          m(1, "stand", "CartPilot certification passed, check the report and sign the certificate.", "11:20", { k: "agent", id: "C-104" }),
          m(2, "ai", "Started v2 from v1. Rules, price and pair moved. v1 continues to work.", "09:28"),
          m(2, "me", "Make R3 stricter, threshold 8", "09:29"),
          m(2, "ai", "Revision 4 saved. Run the assessment again before submitting.", "09:30"),
        ];
        s.feed = [
          { at: "12:52", text: "The Data Mart API has verified the ShopBot 2.1 certificate", who: "Acceptor" },
          { at: "11:20", text: "CartPilot passes v1 certification", who: "Test stand" },
          { at: "09:30", text: "Version v2 has started. v1 continues to work", who: "You" },
        ];
        return s;
      }),
  };
}

export type Actions = ReturnType<typeof useActions>;

interface Ctx { state: State; ready: boolean; saveFailed: boolean; act: Actions; lint: ReturnType<typeof lint> }
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(initialState);
  const [ready, setReady] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const ref = useRef(state);
  ref.current = state;

  useEffect(() => {
    const saved = load();
    if (saved) setState(saved);
    setReady(true);
  }, []);

  const fromOtherTab = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (fromOtherTab.current) { fromOtherTab.current = false; return; }
    setSaveFailed(!save(state));
  }, [state, ready]);

  // Keep tabs in sync: another tab's write replaces this tab's state
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      try { const v = valid(JSON.parse(e.newValue)); if (v) { fromOtherTab.current = true; setState(v); } } catch { /* ignore broken value */ }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const set = useCallback((u: Updater) => setState((s) => u(s)), []);
  const get = useCallback(() => ref.current, []);
  const act = useActions(set, get);
  // actions object is rebuilt each render but closes only over stable set/get
  const actRef = useRef(act);
  actRef.current = act;
  const stableAct = useMemo(() => new Proxy({} as Actions, { get: (_t, k) => (actRef.current as Record<string | symbol, unknown>)[k] }), []);

  // Run simulation: advance one cell every 700 ms while a run is active
  const running = state.runs.some((r) => r.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => actRef.current.tickRun(), 700);
    return () => window.clearInterval(t);
  }, [running]);

  // Wallet confirmation simulation
  useEffect(() => {
    if (state.master.status !== "pending") return;
    const t = window.setTimeout(() => actRef.current.confirmMaster(), 2200);
    return () => window.clearTimeout(t);
  }, [state.master.status]);
  const issuing = state.certificants.find((c) => c.status === "issuing")?.id;
  useEffect(() => {
    if (!issuing) return;
    const t = window.setTimeout(() => actRef.current.confirmAgent(issuing), 2200);
    return () => window.clearTimeout(t);
  }, [issuing]);

  const l = useMemo(() => lint(state), [state]);
  const value = useMemo(() => ({ state, ready, saveFailed, act: stableAct, lint: l }), [state, ready, saveFailed, stableAct, l]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside StoreProvider");
  return c;
}

export { PROJECT };
