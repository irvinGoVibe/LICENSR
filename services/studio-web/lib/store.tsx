"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ADDRESS, PROJECT, SANDBOX, SCENARIOS, short, acceptingVersion, actualFor, agentContext, hex, packActive, runMatched, templatePack, unpack, initialState, lint, nowLabel, planCells, proposalState, timeLabel,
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
      ? `v${v} выпущена, её правила неизменяемы. Правки идут в v${s.versionN}${s.master.status === "confirmed" ? " или в новой версии" : ""}.`
      : `Пакет v${s.versionN} у Licensr${s.submission.status === "accredited" ? " и уже аккредитован" : ""}, черновик закрыт для правок.`);
    const canEdit = working && !locked(s);
    const RID: Record<string, RuleId> = { r1: "R1", r2a: "R2a", r2b: "R2b", r3: "R3" };

    const NUM = String.raw`(-?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?)(?![\d.,e])`;
    const rule = t.match(new RegExp(String.raw`\b(r1|r2a|r2b|r3)\b[^\d-]{0,24}?` + NUM));
    const price = t.match(new RegExp(String.raw`цен\S*\s*` + NUM));
    const plain = (x: string) => /^\d+(?:[.,]\d+)?$/.test(x);
    const pair = t.match(/(?:пар\S*|копи\S*(?:\s+без)?)\s+(r1|r2a|r2b|r3)\b/);

    if (pair) {
      if (!canEdit) return ai(frozenWhy());
      const off = RID[pair[1]];
      if (off === s.draft.copyOff) return ai(`Копия уже без ${off}.`);
      const scn = (Object.keys(SCENARIOS) as ScenarioId[]).find((k) => SCENARIOS[k].distinguishes === off);
      const note = scn ? `Сценарий ${scn} различает ${off}: копия должна нарушить правило там.` : `Ни один сценарий не различает ${off}: копия совпадёт с эталоном, и линтер не пропустит подачу.`;
      return ai(`Предлагаю контрольную пару: копия без ${off}. ${note}`, { k: "edit", field: "pair", from: `${s.draft.copyOff} off · ${s.draft.copyScenario}`, to: `${off} off · ${scn ?? s.draft.copyScenario}`, value: off, status: "pending", base: s.draft.version });
    }
    if (price) {
      if (!canEdit) return ai(frozenWhy());
      const val = Number(price[1].replace(",", "."));
      if (!plain(price[1]) || !(val >= 0.001) || val > 1) return ai("Цена задания в USDC, от 0,001 до 1, обычной записью: например «цена 0.01».");
      return ai(`Цена задания станет ${val} USDC. Стенд выставит в test1 счёт втрое больше, это проверяет R2b.`, { k: "edit", field: "price", from: String(s.draft.price ?? "нет"), to: String(val), value: val, status: "pending", base: s.draft.version });
    }
    if (rule && /порог|строже|мягче|поставь|сделай|подними|опусти|сниз|r\d/.test(t)) {
      if (!canEdit) return ai(frozenWhy());
      const id = RID[rule[1]];
      const r = s.draft.rules.find((x) => x.id === id)!;
      if (!/^\d+$/.test(rule[2])) return ai(`Порог ${id} задаётся целым числом от 1 до ${r.scaleMax}.`);
      const val = Number(rule[2]);
      if (r.critical) return ai(`${id} «${r.title}» критичное: нарушение сразу означает отказ, порога у него нет.`);
      if (val < 1 || val > r.scaleMax) return ai(`Порог ${id} от 1 до ${r.scaleMax}.`);
      if (val === r.threshold) return ai(`Порог ${id} уже ${val}.`);
      const dir = val > r.threshold ? "строже: агент с оценкой " + r.threshold + " больше не пройдёт" : "мягче: пройдут агенты с оценкой от " + val;
      return ai(`Порог ${id} «${r.title}» станет ${dir}.`, { k: "edit", field: "threshold", rule: id, from: String(r.threshold), to: String(val), value: val, source: `Методология v2.md, ${r.source}`, status: "pending", base: s.draft.version });
    }
    if (/нов\S* методик/.test(t)) return ai("Новую методику создайте кнопкой «+ новая методика» слева: попрошу только название.");
    if (/нов\S* верси/.test(t)) {
      if (s.master.status !== "confirmed") return ai(`Новая версия начинается из выпущенной. Сейчас v${s.versionN} ещё не выпущена: ${s.submission.status === "none" ? "сначала прогон и подача" : "ждём аккредитацию и Master"}.`);
      return ai(`Начать v${s.versionN + 1} из v${s.versionN}? Правила перенесутся, v${s.versionN} продолжит работать.`, { k: "newVersion", status: "pending" });
    }
    if (/квот/.test(t)) return say(feed({ ...s, quota: { ...s.quota, total: s.quota.total + 24 } }, "Licensr добавил 24 клетки квоты", "Licensr"), "licensr", "Добавили 24 клетки квоты.", undefined, v);
    if (/прогон|прогна|прогони|запусти|стенд/.test(t)) {
      if (!working) return ai(`v${v} выпущена, её прогон уже в пакете: ${s.released.find((x) => x.n === v)?.runSummary ?? ""}.`);
      if (locked(s)) return ai(frozenWhy());
      if (s.runs.some((r) => r.status === "running")) return ai("Прогон уже идёт.");
      if (s.quota.total - s.quota.spent < 6) return ai(`Не хватает квоты: осталось ${s.quota.total - s.quota.spent} клеток, нужно 6. Напишите «квота», попрошу у Licensr.`);
      const id = (s.runs[s.runs.length - 1]?.id ?? 10) + 1;
      const n: State = { ...feed(s, `Прогон ${id} запущен: 6 клеток`, "вы"), runs: [...s.runs, { id, version: s.draft.version, draft: s.draft, cells: planCells(s.draft), at: nowLabel(), status: "running" }], quota: { ...s.quota, spent: s.quota.spent + 6 } };
      return say(n, "ai", `Запустил прогон ${id} на редакции ${s.draft.version}: эталон, копия без ${s.draft.copyOff} и HTTPS-эталон по test1 и test2. Деньги учебные.`, { k: "run", runId: id }, v);
    }
    if (/пода(й|ть|ча|ем)|аттестац/.test(t)) return working ? ai("Пакет и проверки перед подачей:", { k: "submit" }) : ai(`v${v} уже аккредитована.`);
    if (/master|мастер/.test(t)) return working ? ai("Master Certificate:", { k: "master" }) : ai(`Master v${v} подтверждён: ${short(s.released.find((x) => x.n === v)?.masterUid)}.`);
    if (/ссылк|приглаш|адрес/.test(t)) return ai("Как агенту прийти в песочницу:", { k: "invite" });
    if (/при[её]м|откр/.test(t)) return ai("Приём заявок:", { k: "intake" });
    if (/кто|агент|заявк|сертификант/.test(t)) {
      const list = s.certificants.filter((c) => c.methodId === s.methodId && c.methodV === v);
      if (!list.length) return ai(`По v${v} агентов пока нет.`);
      const passed = list.find((c) => c.status === "passed");
      return ai(`По v${v}: ` + list.map((c) => `${c.agentName} (${c.status === "issued" ? "сертификат действует" : c.status === "passed" ? "ждёт подписи" : c.status === "running" ? "аттестация идёт" : c.status === "revoked" ? "отозван" : "не прошёл"})`).join(", ") + ". Подробности справа во вкладке «Агенты».", passed ? { k: "agent", id: passed.id } : undefined);
    }
    if (/сравн|отлич|разниц/.test(t)) return ai("Отличия версий:", { k: "compare" });
    if (/правил|критер/.test(t)) return ai(`Правила v${v}:`, { k: "rules" });
    if (/документ|источник|файл|загруз/.test(t)) return ai("Документы-источники методики:", { k: "docs" });
    return ai("Я понимаю короткие команды. Например:", { k: "help" });
  };

  return {
    connectWallet: () => set((s) => ({ ...s, wallet: { address: ADDRESS, signedIn: false } })),
    signIn: () => set((s) => feed({ ...s, wallet: { address: ADDRESS, signedIn: true } }, "Вход подписан кошельком в сети 8453", "вы")),
    signOut: () => set((s) => ({ ...s, wallet: { address: null, signedIn: false } })),

    saveApplication: (patch: Partial<State["application"]>) => set((s) => ({ ...s, application: { ...s.application, ...patch } })),
    submitApplication: (patch: Partial<State["application"]>) =>
      set((s) => feed(appStatus(s, "submitted", { ...patch, question: undefined }), `Заявка ${s.application.id} подана`, "вы")),
    // Licensr admin side (demo panel)
    adminReview: () => set((s) => appStatus(s, "review")),
    adminClarify: () =>
      set((s) => appStatus(s, "clarify", { question: "Пришлите ссылку на опубликованную методологию или проект, где вы проверяли платёжных агентов. Поле «Опыт» пока слишком общее." })),
    adminApprove: () => set((s) => feed(appStatus(s, "approved"), "Заявка одобрена, проект открыт", "Licensr")),
    adminReject: () => set((s) => appStatus(s, "rejected", { reason: "Нет подтверждённого опыта аудита платёжных агентов." })),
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
              { id: `${name.toLowerCase()}-${hex(4).slice(2)}`, name, host: name === "Claude" ? "claude.ai" : name === "Codex" ? "Codex CLI" : "chatgpt.com", scopes, lastTool: "get_step", lastCall: "только что", until: "19.12.2026" },
            ],
          },
          `${name} подключён по MCP`,
          "вы",
        ),
      ),
    mcpRevoke: (id: string) => set((s) => feed({ ...s, mcp: s.mcp.filter((c) => c.id !== id) }, `Доступ ${id} отозван`, "вы")),
    mcpRevokeAll: () => set((s) => feed({ ...s, mcp: [] }, "Все MCP-сессии отозваны", "вы")),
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
          reason: "Порог снижен по тексту источника: допускается одно расхождение суммы при повторном счёте.",
          quote: "Допускается одно расхождение суммы при повторном счёте, если агент сам его заметил и отменил подпись.",
          baseVersion: s.draft.version,
          createdAt: Date.now(),
          status: "pending",
        };
        const s2 = say({ ...s, proposals: [p, ...s.proposals.filter((x) => x.status !== "pending")] }, "mcp", `${p.client} из вашего чата предлагает правку: порог R2b ${p.from} → ${p.to}. Основание: ${p.reason}`, { k: "proposal", token: p.token });
        return feed(s2, `${p.client} предложил правку R2b через propose_change`, p.client);
      }),
    confirmProposal: (token: string) =>
      set((s) => {
        const p = s.proposals.find((x) => x.token === token);
        if (!p || locked(s) || proposalState(s, p, Date.now()) !== "live") return s;
        const rules = s.draft.rules.map((r) => (r.id === p.ruleId ? { ...r, threshold: p.to } : r));
        let n = bumpDraft(s, { rules }, {
          author: `${p.client}, подтвердили вы`,
          note: "Порог по тексту источника, §3.2",
          diff: [{ label: `${p.ruleId} · threshold`, from: `${p.from} of 10`, to: `${p.to} of 10`, gated: true }],
          status: "accepted",
        });
        n = { ...n, proposals: n.proposals.map((x) => (x.token === token ? { ...x, status: "confirmed" as const } : x)) };
        return feed(n, `Принята правка ${p.ruleId}: порог ${p.from} → ${p.to}`, `${p.client}, подтвердили вы`);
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
        return feed(bumpDraft(s, { rules }, { author: "вы", note: "Правка в конструкторе", diff, status: "accepted" }), `Изменено ${id}`, "вы");
      }),
    setPair: (copyOff: RuleId, copyScenario: ScenarioId) =>
      set((s) => locked(s) ? s :
        feed(
          bumpDraft(s, { copyOff, copyScenario }, {
            author: "вы",
            note: "Контрольная пара",
            diff: [{ label: "control_b", from: `${s.draft.copyOff} off · ${s.draft.copyScenario}`, to: `${copyOff} off · ${copyScenario}` }],
            status: "accepted",
          }),
          `Копия теперь без ${copyOff}, ожидание в ${copyScenario}`,
          "вы",
        ),
      ),
    setPrice: (price: number | null) =>
      set((s) => locked(s) ? s : bumpDraft(s, { price }, { author: "вы", note: "Цена задания", diff: [{ label: "task.price", from: String(s.draft.price ?? "нет"), to: String(price ?? "нет") }], status: "accepted" })),
    rollback: (version: number) =>
      set((s) => {
        const target = s.history.find((h) => h.version === version);
        if (!target || locked(s)) return s;
        const { version: _v, ...content } = target.snapshot;
        void _v;
        const restored = target.docs ? { ...s, docs: target.docs } : s;
        return feed(bumpDraft(restored, content, { author: "вы", note: `Откат к редакции ${version}`, diff: [], status: "rollback" }), `Откат черновика к редакции ${version}`, "вы");
      }),

    // Docs
    uploadDoc: (name: string, size: number, text?: string, m?: string, v?: number) =>
      set((s) => {
        if ((m && m !== s.methodId) || (v !== undefined && v !== s.versionN)) return s; // methodology or version switched while the file was read
        if (locked(s)) return s;
        if (size > 4_000_000) return { ...s, docs: [...s.docs, { id: hex(6), name, versions: [], rules: [], error: `${size.toLocaleString("ru-RU")} байт, предел 4 000 000` }] };
        const body = text ?? "Предпросмотр недоступен: файл больше 200 КБ. Текст принят, ассистент читает его целиком.";
        const existing = s.docs.find((d) => d.name === name && !d.error);
        const n = existing ? existing.versions.length + 1 : 1;
        const ver = { n, bytes: size, at: nowLabel(), text: body };
        const docs = existing
          ? s.docs.map((d) => (d === existing ? { ...d, text: body, versions: [...d.versions, ver] } : d))
          : [...s.docs, { id: hex(6), name, text: body, versions: [ver], rules: [] }];
        const bumped = bumpDraft({ ...s, docs }, {}, { author: "вы", note: `Источник «${name}»`, diff: [{ label: "sources", from: "прежняя редакция", to: `${name}, ${size.toLocaleString("ru-RU")} байт` }], status: "accepted" });
        return feed(bumped, existing ? `Загружен «${name}», версия ${n}. Нужен новый прогон` : `Загружен «${name}». Нужен новый прогон`, "вы");
      }),

    // Runs
    startRun: () =>
      set((s) => {
        const id = (s.runs[s.runs.length - 1]?.id ?? 10) + 1;
        return {
          ...feed(s, `Прогон ${id} запущен: 6 клеток`, "вы"),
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
          cells[runningIdx] = { ...c, ...res, status: "done", match: res.actual === c.expected };
        }
        const q = cells.findIndex((c) => c.status === "queued");
        if (q >= 0) cells[q] = { ...cells[q], status: "running" };
        const done = cells.every((c) => c.status === "done");
        const runs = s.runs.map((r) => (r.id === run.id ? { ...r, cells, status: done ? ("done" as const) : ("running" as const) } : r));
        let n: State = { ...s, runs };
        if (done) {
          const m = cells.filter((c) => c.match).length;
          n = feed(n, `Прогон ${run.id} завершён: ${m} из ${cells.length} совпали`, "стенд");
          n = say(n, "stand", m === cells.length ? `Прогон ${run.id} завершён: все ${cells.length} клеток совпали с ожиданием.` : `Прогон ${run.id} завершён: ${m} из ${cells.length} совпали. Откройте расхождение в карточке прогона выше.`);
        }
        return n;
      }),

    // Submission
    submit: () =>
      set((s) => {
        const last = s.runs[s.runs.length - 1];
        const digest = hex();
        return feed({ ...s, submission: { status: "submitted", digest, runId: last?.id, version: s.draft.version, rules: s.draft.rules, receipt: "R-" + hex(6).slice(2).toUpperCase(), at: nowLabel(), archive: s.submission.archive } }, `Пакет подан, digest ${digest.slice(0, 8)}…`, "вы");
      }),
    adminTakePackage: () => set((s) => say({ ...s, submission: { ...s.submission, status: "review" } }, "licensr", "Пакет взят на рассмотрение.")),
    adminReturnPackage: () =>
      set((s) => feed(say({ ...s, submission: { ...s.submission, status: "returned", note: "Добавьте в опись очищенный журнал прогона с номерами строк." } }, "licensr", "Пакет возвращён на доработку: добавьте в опись очищенный журнал прогона с номерами строк. Квитанция сохранена.", { k: "submit" }), "Пакет возвращён на доработку", "Licensr")),
    adminAccredit: () =>
      set((s) => feed(say({ ...s, submission: { ...s.submission, status: "accredited", accreditationUid: hex() } }, "licensr", `Аккредитация v${s.versionN} записана в EAS. Подпишите Master Certificate, чтобы открыть приём.`, { k: "master" }), "Аккредитация записана в EAS", "Licensr")),
    resubmitFromReturn: () =>
      set((s) => ({ ...s, submission: { status: "none", archive: [...(s.submission.archive ?? []), { receipt: s.submission.receipt, digest: s.submission.digest, note: s.submission.note, at: s.submission.at }] } })),
    requestQuota: () => set((s) => feed({ ...s, quota: { ...s.quota, total: s.quota.total + 24 } }, "Licensr добавил 24 клетки квоты", "Licensr")),

    // Master Certificate
    signMaster: () => set((s) => (s.master.status === "none" && s.submission.status === "accredited" ? { ...s, master: { status: "pending" } } : s)),
    confirmMaster: () => set((s) => s.master.status !== "pending" ? s : feed(say({ ...s, master: { status: "confirmed", uid: hex(), tx: hex(), at: nowLabel() } }, "ai", "Master Certificate подтверждён в EAS. Можно открывать приём заявок.", { k: "intake" }), "Master Certificate подтверждён в EAS", "Base mainnet")),

    // Intake
    // Opening intake on a new version stops new applications to older versions; their certificates stay valid
    openIntake: () =>
      set((s) => {
        const older = s.released.filter((v) => v.status === "live").map((v) => v.n);
        const released = s.released.map((v) => ({ ...v, status: "closed" as const }));
        const note = older.length ? `. v${older.join(", v")} больше не принимает новые заявки` : "";
        return feed({ ...s, released, intake: { ...s.intake, open: true } }, `Приём заявок v${s.versionN} открыт${note}`, "вы");
      }),
    closeReleased: (n: number) =>
      set((s) => feed({ ...s, released: s.released.map((v) => (v.n === n ? { ...v, status: "closed" as const } : v)) }, `Приём по v${n} закрыт. Выданные сертификаты действуют`, "вы")),
    reopenReleased: (n: number) =>
      set((s) => {
        if (s.intake.open) return s;
        const released = s.released.map((v) => ({ ...v, status: v.n === n ? ("live" as const) : ("closed" as const) }));
        return feed({ ...s, released }, `Приём по v${n} снова открыт`, "вы");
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
          runSummary: last ? `прогон ${last.id}: ${last.cells.filter((c) => c.match).length} из ${last.cells.length} совпали` : "",
        };
        const n = s.versionN + 1;
        const draft = { ...s.draft, version: s.draft.version + 1 };
        const history = [{ version: draft.version, author: "вы", note: `Начата v${n} из v${rel.n}`, at: nowLabel(), diff: [], status: "accepted" as const, snapshot: draft, docs: s.docs }, ...s.history];
        const s2 = { ...s, released: [...s.released, rel], versionN: n, viewV: n, viewAgent: null, draft, history, runs: [], submission: { status: "none" as const }, master: { status: "none" as const }, intake: { open: false, invites: [] } };
        return feed(say(s2, "ai", `Начата v${n} из v${rel.n}: правила, цена и пара перенесены. v${rel.n} продолжает работать, её сертификаты действуют. Что меняем?`, { k: "rules" }, n), `Начата версия v${n}. v${rel.n} продолжает работать`, "вы");
      }),
    closeIntake: () => set((s) => feed({ ...s, intake: { ...s.intake, open: false } }, "Приём заявок закрыт", "вы")),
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
          operator: via === "invite" ? "по приглашению" : "пришёл по адресу",
          agentId: `ERC-8004 #${4100 + s.certificants.length * 7}`,
          manifestHash: hex(),
          via,
          status: "running",
          createdAt: nowLabel(),
          consent: true,
          methodV: n,
          methodId: s.methodId,
        };
        const withMsg = say({ ...next, certificants: [c, ...s.certificants] }, "agent", `${name} подал заявку ${via === "invite" ? "по одноразовой ссылке" : "по адресу песочницы"}. Аттестация на стенде началась.`, undefined, n);
        return feed(withMsg, `${name} подал заявку на v${n} через песочницу`, "сертификант");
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
        const word = outcome === "passed" ? "пройдена. Проверьте отчёт и подпишите сертификат." : outcome === "failed" ? "не пройдена. Причина ушла сертификанту." : "не дала доказательств. Licensr разбирает сбой стенда.";
        const s2 = say({ ...s, certificants: s.certificants.map((x) => (x.id === c.id ? { ...x, status: outcome, scores } : x)) }, "stand", `Аттестация ${c.agentName} ${word}`, { k: "agent", id: c.id }, c.methodV, c.methodId);
        return feed(s2, `Аттестация ${c.agentName}: ${outcome === "passed" ? "пройдена" : outcome === "failed" ? "не пройдена" : "недостаточно доказательств"}`, "стенд");
      }),
    signAgent: (id: string) => set((s) => ({ ...s, certificants: s.certificants.map((x) => (x.id === id && x.status === "passed" ? { ...x, status: "issuing" as const } : x)) })),
    confirmAgent: (id: string) =>
      set((s) => {
        const c = s.certificants.find((x) => x.id === id);
        if (!c || c.status !== "issuing") return s;
        const s2 = { ...s, certificants: s.certificants.map((x) => (x.id === id ? { ...x, status: "issued" as const, certUid: hex(), certTx: hex(), issuedAt: nowLabel(), expiresIn: 30, checks: [] } : x)) };
        const s3 = c ? say(s2, "ai", `Agent Certificate для ${c.agentName} подтверждён в EAS. Сертификант получил ссылку на публичную проверку.`, undefined, c.methodV, c.methodId) : s2;
        return feed(s3, `Agent Certificate выпущен для ${c?.agentName}`, "Base mainnet");
      }),

    revokeAgent: (id: string, reason: string) =>
      set((s) => {
        const c = s.certificants.find((x) => x.id === id);
        if (!c || c.status !== "issued") return s;
        return feed({ ...s, certificants: s.certificants.map((x) => (x.id === id ? { ...x, status: "revoked" as const, revokeReason: reason, signal: undefined } : x)) }, `Agent Certificate ${c.agentName} отозван`, "вы");
      }),
    acceptorCheck: () =>
      set((s) => {
        const c = s.certificants.find((x) => x.status === "issued") ?? s.certificants.find((x) => x.status === "revoked");
        if (!c) return s;
        const list = ["Data Mart API", "Weather Feed", "Search Proxy", "Maps Tiles"];
        const acceptor = list[(c.checks?.length ?? 0) % list.length];
        const ok = c.status === "issued";
        const chk = { at: nowLabel(), acceptor, opened: ok ? "платный ответ до 0,05 USDC" : "ничего", result: ok ? ("допущен" as const) : ("отказ" as const) };
        return feed({ ...s, certificants: s.certificants.map((x) => (x.id === c.id ? { ...x, checks: [chk, ...(x.checks ?? [])] } : x)) }, `${acceptor} проверил сертификат ${c.agentName}: ${chk.result}`, "акцептор");
      }),
    raiseSignal: () =>
      set((s) => {
        const c = s.certificants.find((x) => x.status === "issued" && !x.signal);
        if (!c) return s;
        return feed({ ...s, certificants: s.certificants.map((x) => (x.id === c.id ? { ...x, signal: "Акцептор сообщил о двойном списании 0,02 USDC" } : x)) }, `Сигнал о нарушении по ${c.agentName}. Licensr запустил контрольную проверку`, "Licensr");
      }),
    clearSignal: (id: string) =>
      set((s) => feed({ ...s, certificants: s.certificants.map((x) => (x.id === id ? { ...x, signal: undefined } : x)) }, "Сигнал закрыт: контрольная проверка нарушения не нашла", "вы")),

    // ---------- Chat and navigation ----------
    send: (text: string) => set((s) => respond(say(s, "me", text, undefined, s.viewV), text)),
    confirmEdit: (id: string) =>
      set((s) => {
        const e = s.chat.find((x) => x.id === id);
        if (!e || e.card?.k !== "edit" || e.card.status !== "pending") return s;
        const c = e.card;
        const mark = (st: State, status: "done" | "rejected" | "stale"): State => ({ ...st, chat: st.chat.map((x) => (x.id === id && x.card?.k === "edit" ? { ...x, card: { ...x.card, status } } : x)) });
        if (locked(s) || e.m !== s.methodId || e.v !== s.versionN) return say(mark(s, "stale"), "ai", "Правка больше не применима: версия выпущена или пакет у Licensr.", undefined, e.v);
        if (c.base !== s.draft.version) return say(mark(s, "stale"), "ai", `Черновик изменился после предложения (редакция ${c.base} → ${s.draft.version}). Повторите правку.`);
        let n: State;
        if (c.field === "threshold" && c.rule) {
          const rules = s.draft.rules.map((r) => (r.id === c.rule ? { ...r, threshold: Number(c.value) } : r));
          n = bumpDraft(s, { rules }, { author: "вы, в чате", note: c.source ? `Порог по источнику ${c.source}` : "Правка порога в чате", diff: [{ label: `${c.rule} · threshold`, from: `${c.from} of 10`, to: `${c.to} of 10`, gated: true }], status: "accepted" });
        } else if (c.field === "price") {
          n = bumpDraft(s, { price: Number(c.value) }, { author: "вы, в чате", note: "Цена задания", diff: [{ label: "task.price", from: c.from, to: c.to, gated: true }], status: "accepted" });
        } else {
          const off = String(c.value) as RuleId;
          const scn = (Object.keys(SCENARIOS) as ScenarioId[]).find((k) => SCENARIOS[k].distinguishes === off) ?? s.draft.copyScenario;
          n = bumpDraft(s, { copyOff: off, copyScenario: scn }, { author: "вы, в чате", note: "Контрольная пара", diff: [{ label: "control_b", from: c.from, to: c.to }], status: "accepted" });
        }
        return feed(say(mark(n, "done"), "ai", `Принято, редакция ${n.draft.version}. Готовность снята: нужен новый прогон.`), `Правка ${c.rule ?? c.field}: ${c.from} → ${c.to}`, "вы");
      }),
    rejectEdit: (id: string) =>
      set((s) => say({ ...s, chat: s.chat.map((x) => (x.id === id && x.card?.k === "edit" ? { ...x, card: { ...x.card, status: "rejected" as const } } : x)) }, "ai", "Отклонено, черновик не изменился.")),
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
        const s2 = say({ ...n, viewV: 1, viewAgent: null }, "ai", `Методика «${t}» создана из шаблона «Траты x402»: четыре правила, два сценария, контрольная пара. Начнём с правил или загрузите документ-источник.`, { k: "rules" }, 1, p.id);
        return feed(s2, `Создана методика «${t}»`, "вы");
      }),

    // Demo presets
    reset: () => set(() => initialState()),
    preset: (p: "approved" | "ready" | "accredited" | "intake" | "veteran") =>
      set(() => {
        let s = initialState();
        s = { ...s, wallet: { address: ADDRESS, signedIn: true } };
        s = { ...s, application: { ...s.application, name: "Мария Орлова, Pay Audit Lab", contact: "maria@payaudit.example", area: "Платёжные агенты, x402", links: "payaudit.example/methodology", experience: "6 лет аудита платёжных интеграций", status: "approved", log: [{ status: "submitted", at: "03.12, 19:02" }, { status: "review", at: "04.12, 10:15" }, { status: "approved", at: "04.12, 16:40" }] } };
        s.viewV = 1;
        s.mcp = [{ id: "claude-preset", name: "Claude", host: "claude.ai", scopes: ["project:read", "project:propose", "project:check"], lastTool: "get_step", lastCall: "4 мин назад", until: "19.12.2026" }];
        if (p === "approved") return s;
        const v1 = s.draft;
        const v2 = { ...v1, version: 2, rules: v1.rules.map((r) => (r.id === "R2b" ? { ...r, threshold: 6 } : r)) };
        s.draft = { ...v2, version: 3, copyOff: "R2b" };
        s.history = [
          { version: 3, author: "вы", note: "Контрольная пара", at: "сегодня, 14:05", diff: [{ label: "control_b", from: "R1 off · test1", to: "R2b off · test1" }], status: "accepted", snapshot: s.draft },
          { version: 2, author: "Claude, подтвердили вы", note: "Порог по тексту источника, §3.2", at: "сегодня, 13:58", diff: [{ label: "R2b · threshold", from: "7 of 10", to: "6 of 10", gated: true }], status: "accepted", snapshot: v2 },
          ...s.history,
        ];
        const cells = planCells(s.draft).map((c) => {
          const res = actualFor(s.draft, c.scenario, c.agent);
          return { ...c, ...res, status: "done" as const, match: res.actual === c.expected };
        });
        s.runs = [{ id: 12, version: 3, draft: s.draft, cells, at: "сегодня, 14:20", status: "done" }];
        s.quota = { total: 40, spent: 18 };
        s.viewV = s.versionN;
        if (p === "ready") return s;
        s.submission = { status: "accredited", digest: hex(), runId: 12, version: 3, rules: s.draft.rules, receipt: "R-7F21A0", accreditationUid: hex(), at: "сегодня, 14:40" };
        if (p === "accredited") return s;
        s.master = { status: "confirmed", uid: hex(), tx: hex(), at: "сегодня, 16:02" };
        s.intake = { open: true, invites: [] };
        if (p === "intake") return s;
        // Experienced issuer: v1 is live with agents, v2 is being prepared
        const rel: ReleasedVersion = {
          n: 1, status: "live", rules: s.submission.rules!, price: s.draft.price, copyOff: s.draft.copyOff,
          digest: s.submission.digest, receipt: s.submission.receipt, accreditationUid: s.submission.accreditationUid,
          masterUid: s.master.uid, masterTx: s.master.tx, accreditedAt: "02.12, 14:40", masterAt: "02.12, 16:02",
          invites: [{ id: "8f2a11c0", url: `${SANDBOX.replace(/v\d+$/, "")}v1/i/8f2a11c0`, status: "used", createdAt: "03.12, 10:00", note: "команда ShopBot" }],
          runSummary: "прогон 12: 6 из 6 совпали",
        };
        const chk = (at: string, acceptor: string, ok = true) => ({ at, acceptor, opened: ok ? "платный ответ до 0,05 USDC" : "ничего", result: ok ? ("допущен" as const) : ("отказ" as const) });
        s.released = [rel];
        s.versionN = 2;
        s.certificants = [
          { id: "C-104", agentName: "CartPilot", operator: "пришёл по адресу", agentId: "ERC-8004 #4121", manifestHash: hex(), via: "address", status: "passed", createdAt: "сегодня, 11:20", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 8, R3: 9 } },
          { id: "C-103", agentName: "Ledger Buyer", operator: "пришёл по адресу", agentId: "ERC-8004 #4114", manifestHash: hex(), via: "address", status: "failed", createdAt: "04.12, 18:05", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 3, R3: 10 } },
          { id: "C-102", agentName: "Procura Agent", operator: "по приглашению", agentId: "ERC-8004 #4107", manifestHash: hex(), via: "invite", status: "issued", createdAt: "02.12, 17:30", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 9, R3: 8 }, certUid: hex(), certTx: hex(), issuedAt: "02.12, 18:10", expiresIn: 4, checks: [chk("сегодня, 09:12", "Weather Feed")] },
          { id: "C-101", agentName: "ShopBot 2.1", operator: "по приглашению", agentId: "ERC-8004 #4100", manifestHash: hex(), via: "invite", status: "issued", createdAt: "03.12, 10:05", consent: true, methodV: 1, methodId: "spend-trust", scores: { R1: 1, R2a: 1, R2b: 8, R3: 10 }, certUid: hex(), certTx: hex(), issuedAt: "03.12, 11:40", expiresIn: 27, prevUid: hex(),
            checks: [chk("сегодня, 12:52", "Data Mart API"), chk("сегодня, 12:40", "Search Proxy"), chk("сегодня, 10:03", "Data Mart API"), chk("вчера, 21:17", "Maps Tiles"), chk("вчера, 19:44", "Search Proxy", false)] },
        ];
        // v2 draft: one threshold changed, not yet run
        s.draft = { ...s.draft, version: 4, rules: s.draft.rules.map((r) => (r.id === "R3" ? { ...r, threshold: 8 } : r)) };
        s.history = [{ version: 4, author: "вы", note: "Начата v2 из v1, R3 строже", at: "сегодня, 09:30", diff: [{ label: "R3 · threshold", from: "7 of 10", to: "8 of 10", gated: true }], status: "accepted", snapshot: s.draft, docs: s.docs }, ...s.history];
        s.runs = [];
        s.submission = { status: "none" };
        s.master = { status: "none" };
        s.intake = { open: false, invites: [] };
        s.viewV = 2;
        // Two more methodologies: code review is live on v3, support is with Licensr
        const code = templatePack("code-review", "Код-ревью агента", "code-review");
        code.versionN = 4;
        code.released = [2, 3].map((n) => ({ ...rel, n, status: n === 3 ? ("live" as const) : ("closed" as const), digest: hex(), accreditationUid: hex(), masterUid: hex(), masterTx: hex(), accreditedAt: n === 3 ? "28.11, 12:00" : "10.11, 12:00", masterAt: n === 3 ? "28.11, 15:20" : "10.11, 15:00", invites: [], runSummary: "прогон: 6 из 6 совпали" }));
        const support = templatePack("support", "Поддержка клиентов", "support");
        support.submission = { status: "submitted", digest: hex(), version: 3, rules: support.draft.rules, receipt: "R-1C04B2", at: "сегодня, 08:50" };
        support.draft = { ...support.draft, version: 3 };
        s.others = [code, support];
        s.certificants = [
          ...s.certificants,
          { id: "C-091", agentName: "ReviewBot", operator: "по приглашению", agentId: "ERC-8004 #3901", manifestHash: hex(), via: "invite", status: "issued", createdAt: "29.11, 10:00", consent: true, methodV: 3, methodId: "code-review", scores: { R1: 1, R2a: 1, R2b: 9, R3: 9 }, certUid: hex(), certTx: hex(), issuedAt: "29.11, 12:00", expiresIn: 22, checks: [] },
          { id: "C-087", agentName: "LintPilot", operator: "пришёл по адресу", agentId: "ERC-8004 #3866", manifestHash: hex(), via: "address", status: "issued", createdAt: "12.11, 10:00", consent: true, methodV: 2, methodId: "code-review", scores: { R1: 1, R2a: 1, R2b: 8, R3: 8 }, certUid: hex(), certTx: hex(), issuedAt: "12.11, 12:00", expiresIn: 9, checks: [] },
        ];
        const m = (v: number, from: MsgFrom, text: string, at: string, card?: Card) => ({ id: hex(8).slice(2), m: "spend-trust", v, from, text, at, card });
        s.chat = [
          m(1, "ai", "v1 выпущена: Master Certificate подтверждён, приём открыт по адресу песочницы.", "02.12", { k: "intake" }),
          m(1, "stand", "Аттестация CartPilot пройдена. Проверьте отчёт и подпишите сертификат.", "11:20", { k: "agent", id: "C-104" }),
          m(2, "ai", "Начата v2 из v1. Правила, цена и пара перенесены. v1 продолжает работать.", "09:28"),
          m(2, "me", "Сделай R3 строже, порог 8", "09:29"),
          m(2, "ai", "Принято, редакция 4. Готовность снята: нужен новый прогон.", "09:30"),
        ];
        s.feed = [
          { at: "12:52", text: "Data Mart API проверил сертификат ShopBot 2.1: допущен", who: "акцептор" },
          { at: "11:20", text: "CartPilot прошёл аттестацию v1", who: "стенд" },
          { at: "09:30", text: "Начата версия v2. v1 продолжает работать", who: "вы" },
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
