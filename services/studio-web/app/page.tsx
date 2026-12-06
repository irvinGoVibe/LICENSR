"use client";

import { useEffect, useRef, useState } from "react";
import { BASE } from "@/lib/base";
import { LiveProvider, useLive } from "@/lib/live";
import { reasonRu, STEPS, STEP_LABEL, STEP_QUESTION, shortHex, type Profile } from "@/lib/api";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import { CountersView, DocsPanel, LiveCardView, MasterView, RulesView, RunsList, StepView, VersionsPanel } from "@/components/live/LiveCards";
import { WalletSignIn } from "@/components/auth/SignIn";
import { ListingPanel } from "@/components/live/ListingPanel";

const LOGIN = "/login?next=/studio";

function Logo() {
  return <><img className="logo-l" src={`${BASE}/brand/logo.svg`} alt="Licensr" /><img className="logo-d" src={`${BASE}/brand/logo-dark.svg`} alt="" /></>;
}

// ---------- Gates: sign-in and application ----------

function Center({ children }: { children: React.ReactNode }) {
  return <div className="lgate live-gate"><div className="lgate-in"><div className="s-brand" style={{ border: 0, padding: 0, height: "auto", marginBottom: 20 }}><Logo /><span>Studio</span></div>{children}</div></div>;
}

function SignIn() {
  const { act } = useLive();
  return (
    <Center>
      <WalletSignIn onDone={() => void act.boot()} />
      <p className="small muted lalt">Не получается войти? <a className="linkish" href={LOGIN}>Вход на странице сервера</a></p>
    </Center>
  );
}

/** Sign out; if the server did not confirm it, say so and stay: the session cookie may still be live. */
function LogoutButton({ style }: { style?: React.CSSProperties }) {
  const { act } = useLive();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const out = async () => { setState("busy"); if (!(await act.logout())) setState("failed"); };
  return (
    <>
      <button type="button" className="linkish small" onClick={out} disabled={state === "busy"} style={style}>{state === "busy" ? "Выхожу…" : "Выйти"}</button>
      {state === "failed" && <span className="s-warn small" role="alert" style={{ flexBasis: "100%" }}>Выход не завершён: сервер не подтвердил его, сессия ещё действует. Проверьте связь и нажмите «Выйти» снова.</span>}
    </>
  );
}

/** Licensr admin pages, as on the server sign-in page. */
function AdminLinks() {
  const { session } = useLive();
  if (!session?.admin) return null;
  return <span className="small"><a className="linkish" href="/admin">Заявки эмитентов</a> · <a className="linkish" href="/admin/accreditation">Аккредитация пакетов</a></span>;
}

const STATUS_RU: Record<string, string> = { draft: "черновик", submitted: "на рассмотрении у Licensr", needs_info: "нужны уточнения", approved: "одобрена", rejected: "отклонена" };

function Application() {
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
      : <input className="ctl" value={f[k]} disabled={!canEdit} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setSaved(false); }} />}</label>
  );
  return (
    <Center>
      <h3>Заявка эмитента<span className="dot">.</span></h3>
      <p className="muted small">Кошелёк <span className="mono">{shortHex(session?.address)}</span> · статус: <b>{STATUS_RU[st]}</b></p>
      {app?.adminComment && <p className="cnote">Комментарий Licensr: {app.adminComment}</p>}
      {st === "submitted" && <p className="cnote">Licensr рассматривает заявку. Страница обновится сама, когда придёт решение.</p>}
      {lastError && <p className="s-warn" role="alert" style={{ marginTop: 12 }}>{lastError}</p>}
      <div className="lform">
        {field("name", "Имя или организация")}
        {field("contact", "Контакт")}
        {field("expertise", "Экспертиза: какие агенты и риски вы оцениваете", true)}
        {field("experience", "Опыт", true)}
        <label className="lfield"><span>Ссылки с https://, по одной в строке</span><textarea className="ctl" rows={2} value={links} disabled={!canEdit} onChange={(e) => { setLinks(e.target.value); setSaved(false); }} /></label>
      </div>
      {canEdit && (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={!ready || !!busy} onClick={submit}>{st === "needs_info" ? "Отправить уточнения" : "Отправить заявку"}</button>
          <button className="btn" disabled={!!busy} onClick={save}>{saved ? "Сохранено" : "Сохранить черновик"}</button>
        </div>
      )}
      <div className="row" style={{ marginTop: 16 }}><button className="linkish small" onClick={() => act.boot()}>Обновить статус</button><LogoutButton /><AdminLinks /></div>
    </Center>
  );
}

// ---------- 1. Left ----------

function Left({ onPick }: { onPick: () => void }) {
  const { projects, activeId, b, act, busy, session, grants, lastError } = useLive();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<"x402" | "bloxchain">("x402");
  const pending = b?.proposals.filter((p) => p.status === "pending" && b.meth.revision === p.baseRevision && Date.now() - Date.parse(p.createdAt) < 600_000) ?? [];
  const live = grants.filter((g) => !g.revokedAt);
  const todo: { id: string; t: string; d: string; go: () => void }[] = [
    ...pending.map((p) => ({ id: p.id, t: p.proposedBy.startsWith("mcp:") ? `Ассистент: ${p.reason}` : p.reason, d: "подтвердить", go: () => act.showProposal(p.id) })),
  ];
  if (b && b.step.nextStep && b.step.step !== "submitted") todo.push({ id: "step", t: `Шаг «${STEP_LABEL[b.step.step]}» готов`, d: "дальше", go: () => act.advance() });
  if (b?.reviews.some((r) => r.masterStatus === "needs_reconciliation" || r.masterStatus === "submitting")) todo.push({ id: "master-check", t: "Исход подписи Master неизвестен", d: "проверить", go: () => act.send("master") });
  if (b?.reviews.some((r) => r.issuanceOpen)) todo.push({ id: "master", t: "Аккредитация есть", d: "подписать Master", go: () => act.send("master") });
  return (
    <aside className="s-left" id="live-methods" aria-label="Методики" tabIndex={-1}>
      <button className="s-close l btn sm" onClick={onPick} aria-label="Закрыть методики">Закрыть ×</button>
      <div className="s-brand"><Logo /><span>Studio</span></div>
      <div className="s-scroll">
        <div className="sh">Нужно вас {todo.length > 0 && <span className="cnt">{todo.length}</span>}</div>
        {todo.length === 0 ? <p className="none">Сейчас ход не за вами.</p> : todo.map((x) => <button key={x.id} type="button" className="it" onClick={() => { x.go(); onPick(); }}><span className="mk sig" /><span className="t">{x.t}</span><small>{x.d}</small></button>)}

        <div className="sh">Мои методики <small>{projects.length}</small></div>
        {projects.map((p) => {
          const active = p.id === activeId;
          const step = active && b ? b.step.step : p.step?.step;
          return (
            <div key={p.id}>
              <button type="button" className={`it m ${active ? "on" : ""}`} aria-current={active} onClick={() => { void act.select(p.id); onPick(); }}><span className="t">{p.name}</span>{step && <small>{STEP_LABEL[step].toLowerCase()}</small>}</button>
              {active && b && b.revisions.filter((r) => r.status === "fixed").map((r) => (
                <div key={r.revision} className="it v" style={{ cursor: "default" }}><span className="mk" /><span className="t">ред. {r.revision}</span><small>зафиксирована{b.reviews.some((x) => x.revision === r.revision) ? " · подана" : ""}</small></div>
              ))}
            </div>
          );
        })}
        <p className="none">Осталось методик: {Math.max(0, 3 - projects.length)} из 3.</p>
        {adding ? (
          <form className="newm" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void act.createProject(name, template).then((created) => { if (created) { setName(""); setAdding(false); onPick(); } }); }}>
            <input className="ctl" autoFocus placeholder="Название методики" aria-label="Название методики" value={name} onChange={(e) => setName(e.target.value)} style={{ width: "100%", height: 32 }} />
            <label className="small" htmlFor="project-template">Шаблон</label>
            <select id="project-template" className="ctl" value={template} onChange={(e) => setTemplate(e.target.value as "x402" | "bloxchain")} style={{ width: "100%" }}><option value="x402">Траты x402</option><option value="bloxchain">Bloxchain: платежи через SpendGuard</option></select>
            <p className="small muted">{template === "x402" ? "Проверка платежей x402 в двух сценариях." : "Проверка платежей агента через SpendGuard на стенде."}</p>
            {lastError && <p className="s-warn" role="alert">{lastError}</p>}
            <div className="row" style={{ marginTop: 6 }}><button className="btn sm primary" disabled={!name.trim() || !!busy}>Создать</button><button type="button" className="btn sm" onClick={() => setAdding(false)}>Отмена</button></div>
          </form>
        ) : <button type="button" className="it add" style={{ paddingLeft: 8 }} onClick={() => setAdding(true)}>+ новая методика</button>}

        <div className="sh">Агенты</div>
        <p className="none">Приём агентов откроется после Master Certificate. В этой сборке он показан в демо: <a className="linkish" href={`${BASE}/demo`}>открыть демо</a>.</p>
      </div>
      <div className="s-foot">
        <span><span className={`mk ${live.length ? "live" : ""}`} /> {live.length ? `Ассистентов по MCP: ${live.length}` : "Ассистент не подключён"}</span>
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
    step.nextStep ? "дальше" : step.step === "run" ? "запустить прогон" : step.step === "verified_package" ? "подать" : step.step === "sources" ? "решение: " : step.step === "submitted" ? "master" : "проверь шаг",
    "проверь шаг", ...(step.step === "submitted" ? ["витрина"] : []), "правила", "документы", "версии", "квота",
  ].filter((v, i, a) => a.indexOf(v) === i);
  const go = (t: string) => { if (busy) return; if (t.endsWith(": ")) { setText(t); return; } void act.send(t); };
  const submit = () => { const t = text.trim(); if (!t || busy) return; setText(""); void act.send(t); };
  const WHO: Record<string, string> = { ai: "Ассистент Студии", mcp: "Ассистент по MCP", licensr: "Licensr", stand: "Стенд" };
  return (
    <main className="s-center">
      <div className="s-ctx">
        <button className="s-tgl l" onClick={onLeft} aria-label="Методики" aria-expanded={left} aria-controls="live-methods">☰</button>
        <b title={b?.project.name}>{b ? b.project.name : "Студия"}</b>
        {b && <span className="badge">{STEP_LABEL[b.step.step].toLowerCase()}</span>}
        {b && <span className="small muted s-revision">редакция {b.meth.revision}{b.meth.status === "fixed" ? " · зафиксирована" : ""}</span>}
        <span style={{ marginLeft: "auto" }} />
        <span className="theme hide-s" role="group" aria-label="Источник сообщений">{(["all", "here", "mcp"] as const).map((v) => <button key={v} type="button" aria-pressed={src === v} onClick={() => setSrc(v)}>{v === "all" ? "Все" : v === "here" ? "Студия" : "MCP"}</button>)}</span>
        <button className="s-tgl r" onClick={onRight} aria-label="Состояние" aria-expanded={right} aria-controls="live-state">▥</button>
      </div>
      <div className="s-thread" role="log" aria-label="Переписка по методике" aria-relevant="additions">
        {!b ? (
          <div className="s-empty"><h3>Создайте первую методику</h3><p className="muted">Слева нажмите «+ новая методика» и выберите шаблон.</p></div>
        ) : msgs.length === 0 ? (
          <div className="s-empty"><h3>{b.project.name}</h3><p className="muted">{b.project.template === "bloxchain" && b.step.step === "scenarios" ? "Подтвердите ожидания Based и Full Port в сценарии onchain. Это фиксирует редакцию." : STEP_QUESTION[b.step.step]}</p><p className="muted small">Пишите короткими командами или нажмите подсказку ниже. Свободный разговор идёт через вашего ассистента по MCP: вкладка «Ассистенты».</p></div>
        ) : msgs.map((m) => (
          <div key={m.id} className={`s-msg ${m.from === "me" ? "me" : "them"} from-${m.from}`}>
            {m.from !== "me" && <div className="who">{m.from === "mcp" ? <span className="badge">Ассистент по MCP</span> : WHO[m.from]} <span className="muted">{m.at}</span></div>}
            <div className="bubble">{m.text}{m.card && (repeated(m) ? m.text.trim().endsWith(":") && <p className="cnote">Актуальные данные ниже.</p> : <LiveCardView msg={m} />)}</div>
          </div>
        ))}
        {busy && <div className="s-msg them"><div className="bubble"><span className="spin" aria-hidden="true" /> {busy}…</div></div>}
        <div ref={end} />
      </div>
      <div className="s-input">
        {chips.length > 0 && <div className="chips">{chips.map((c, i) => <button key={c} type="button" className={`chip ${i === 0 ? "next" : ""}`} disabled={!!busy} onClick={() => go(c)}>{c.trim()}</button>)}</div>}
        <div className="box">
          <textarea value={text} placeholder={b ? "Напишите, что сделать с методикой…" : "Сначала создайте методику"} aria-label="Сообщение. Enter: отправить, Shift+Enter: новая строка" disabled={!b} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          <button className="send" aria-label="Отправить" disabled={!b || !text.trim() || !!busy} onClick={submit}>↑</button>
        </div>
      </div>
    </main>
  );
}

// ---------- 3. Right ----------

type Tab = "step" | "rules" | "docs" | "versions" | "submit" | "listing" | "mcp";

type Client = "claude" | "chatgpt" | "cursor" | "copilot" | "code";
const CLIENTS: [Client, string][] = [["claude", "Claude"], ["chatgpt", "ChatGPT"], ["copilot", "Copilot в VS Code"], ["cursor", "Cursor"], ["code", "Claude Code"]];

function Steps({ c, url }: { c: Client; url: string }) {
  const code = (t: string) => <pre className="reader mono" style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: "6px 0" }}>{t}</pre>;
  if (c === "claude") return <ol className="lsteps"><li>Claude: Customize → Connectors → + Add → Add custom connector. В организации коннектор добавляет владелец или участник с нужными правами.</li><li>Адрес: <code className="mono">{url}</code>. Выберите OAuth и Automatic registration (DCR). Client ID и секрет вводить не нужно.</li><li>На странице согласия войдите кошельком эмитента, выберите методику и права, нажмите Allow.</li></ol>;
  if (c === "chatgpt") return <ol className="lsteps"><li>ChatGPT в браузере: Plugins → «+» → Add custom MCP server. В прежнем интерфейсе: Настройки → Приложения → Создать. Доступ зависит от тарифа и прав в рабочем пространстве.</li><li>Укажите адрес <code className="mono">{url}</code> и аутентификацию OAuth.</li><li>Войдите кошельком на странице согласия, выберите методику и права. После проверки инструментов создайте подключение и выберите его в новом чате.</li></ol>;
  if (c === "copilot") return <ol className="lsteps"><li>В проекте создайте <code className="mono">.vscode/mcp.json</code>: {code(`{\n  "servers": {\n    "licensr": { "type": "http", "url": "${url}" }\n  }\n}`)}</li><li>Нажмите Start над сервером, VS Code откроет страницу согласия Licensr.</li><li>В чате Copilot в режиме агента включите инструменты licensr.</li></ol>;
  if (c === "cursor") return <ol className="lsteps"><li>Добавьте в <code className="mono">~/.cursor/mcp.json</code>: {code(`{\n  "mcpServers": {\n    "licensr": { "url": "${url}" }\n  }\n}`)}</li><li>В настройках MCP нажмите Login у licensr и пройдите согласие.</li><li className="muted">Если Cursor вернёт адрес возврата со своей схемой <code className="mono">cursor://</code>, сервер его отклонит: он принимает только HTTPS и локальный HTTP. Тогда подключайте через Claude Code или Copilot.</li></ol>;
  return <ol className="lsteps"><li>В терминале: {code(`claude mcp add --transport http licensr ${url}`)}</li><li>В Claude Code выполните <code className="mono">/mcp</code> → licensr → Authenticate.</li></ol>;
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
      <p className="small" style={{ margin: 0 }}>Подключите своего ИИ-ассистента: он читает методику, проверяет шаг и предлагает правки. Принять правку можно только здесь, в течение 10 минут.</p>
      <p className="k" style={{ marginTop: 12 }}>Адрес коннектора MCP</p>
      <div className="row"><code className="mono small" style={{ wordBreak: "break-all" }}>{url}</code><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => undefined); }}>{copied ? "Скопировано" : "Копировать"}</button></div>
      <div className="theme" role="group" aria-label="Ассистент" style={{ marginTop: 12, flexWrap: "wrap" }}>{CLIENTS.map(([k, l]) => <button key={k} type="button" aria-pressed={client === k} onClick={() => setClient(k)}>{l}</button>)}</div>
      {local && (client === "claude" || client === "chatgpt") && <p className="s-warn">Этот адрес доступен только на вашем компьютере. {client === "claude" ? "Claude" : "ChatGPT"} не подключится к нему напрямую. Для облачного подключения используйте публичный HTTPS-адрес MCP. Локально используйте Claude Code или Copilot в VS Code.</p>}
      <Steps c={client} url={url} />
      <p className="small muted" style={{ margin: "4px 0 0" }}>Проверка: попросите ассистента «вызови get_step». Права: <span className="mono">project:read</span> читать, <span className="mono">project:propose</span> предлагать правки, <span className="mono">project:check</span> проверять шаг.</p>
      <p className="k" style={{ marginTop: 16 }}>Выданные разрешения {live.length > 0 && <span className="badge ok">активных {live.length}</span>}</p>
      {grants.length === 0 ? <p className="cnote" style={{ marginTop: 0 }}>Пока ни одного. После согласия ассистент появится здесь.</p> : (
        <table className="t"><tbody>{grants.map((g) => (
          <tr key={g.id}><td><b>{g.clientName}</b><div className="small muted">{g.projectName}{b && g.projectId === b.project.id ? " · открыта" : ""}</div></td><td className="small">{g.scopes.join(", ")}</td><td>{g.revokedAt ? <span className="badge">отозвано</span> : <button className="btn sm" disabled={!!busy} onClick={() => act.revokeGrant(g.id)}>Отозвать</button>}</td></tr>
        ))}</tbody></table>
      )}
      <div className="row" style={{ marginTop: 8 }}><button className="linkish small" onClick={() => act.reloadGrants()}>Обновить список</button></div>
    </>
  );
}

function Right({ onClose }: { onClose: () => void }) {
  const { b, act, busy } = useLive();
  const [tab, setTab] = useState<Tab>("step");
  const tabs: [Tab, string][] = [["step", "Шаг"], ["rules", "Правила"], ["docs", "Файлы"], ["versions", "Редакции"], ["submit", "Выпуск"], ["listing", "Витрина"], ["mcp", "Ассистенты"]];
  const step = b?.step;
  const idx = step ? STEPS.indexOf(step.step) : -1;
  const action = !step ? null
    : step.nextStep && step.step !== "verified_package" ? { t: `Перейти: ${STEP_LABEL[step.nextStep]}`, go: () => act.advance() }
    : step.step === "run" ? { t: "Запустить прогон", go: () => act.startRun() }
    : step.step === "verified_package" ? { t: "Собрать пакет", go: () => act.preparePackage() }
    : step.step === "submitted" ? { t: "Аккредитация и Master", go: () => setTab("submit") }
    : null;
  return (
    <aside className="s-right" id="live-state" aria-label="Состояние методики" tabIndex={-1}>
      <div className="s-drawer-head"><b>Состояние методики</b><button className="btn sm" onClick={onClose} aria-label="Закрыть состояние методики">Закрыть ×</button></div>
      <div className="r-tabs" role="tablist" aria-label="Данные методики" onKeyDown={(e) => {
        const i = tabs.findIndex(([k]) => k === tab);
        const n = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i + tabs.length - 1) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
        if (n < 0) return;
        e.preventDefault(); setTab(tabs[n][0]); (e.currentTarget.children[n] as HTMLElement).focus();
      }}>{tabs.map(([k, l]) => <button key={k} id={`live-tab-${k}`} role="tab" aria-controls="live-tabpanel" tabIndex={tab === k ? 0 : -1} aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="r-body" id="live-tabpanel" role="tabpanel" aria-labelledby={`live-tab-${tab}`} tabIndex={0}>
        {!b ? <p className="cnote">Нет открытой методики.</p> : tab === "step" ? (
          <>
            {step && <div className={`next ${action ? "on" : ""}`}><b>{STEP_LABEL[step.step]}</b><p className="small muted" style={{ margin: "4px 0 8px" }}>{b.project.template === "bloxchain" && step.step === "scenarios" ? "Подтвердите ожидания Based и Full Port в сценарии onchain. Это фиксирует редакцию." : STEP_QUESTION[step.step]}{step.reason ? ` Что мешает: ${reasonRu(step.reason)}` : ""}</p>{action && <button className="btn sm primary" disabled={!!busy} onClick={action.go}>{action.t}</button>}</div>}
            <div>
              <p className="k">Путь методики</p>
              <ol className="lpath">{STEPS.map((s, i) => <li key={s} className={i < idx ? "done" : i === idx ? "cur" : ""}>{STEP_LABEL[s]}</li>)}</ol>
            </div>
            <CountersView />
            <div><p className="k">Прогоны</p><RunsList /></div>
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
  const { gate, offlineWhy, act } = useLive();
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
  if (gate === "loading") return <div className="s-boot live-boot" role="status"><span className="spin" aria-hidden="true" /><span>Загружаю Студию…</span></div>;
  if (gate === "signin") return <SignIn />;
  if (gate === "application") return <Application />;
  if (gate === "offline") return <Center><h3>Сервер Licensr недоступен</h3><p className="muted">Не удалось получить данные ({offlineWhy}). Повторите через минуту.</p><button className="btn" onClick={() => act.boot()}>Повторить</button></Center>;
  return (
    <div ref={shell} className={`studio live-studio ${left ? "show-l" : ""} ${right ? "show-r" : ""}`}>
      <Left onPick={() => setLeft(false)} />
      <Chat left={left} right={right} onLeft={() => { setLeft(!left); setRight(false); }} onRight={() => { setRight(!right); setLeft(false); }} />
      <Right onClose={() => setRight(false)} />
      {(left || right) && <div className="s-scrim" onClick={() => { setLeft(false); setRight(false); }} />}
    </div>
  );
}

export default function Page() {
  return <LiveProvider><Studio /></LiveProvider>;
}
