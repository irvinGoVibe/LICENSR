"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { TopBar } from "@/components/Shell";
import type { AppStatus } from "@/lib/model";

const STEPS: { s: AppStatus; label: string }[] = [
  { s: "draft", label: "Черновик" },
  { s: "submitted", label: "Подана" },
  { s: "review", label: "На рассмотрении" },
  { s: "approved", label: "Одобрена" },
];
const LABEL: Record<AppStatus, string> = { draft: "Черновик", submitted: "Подана", review: "На рассмотрении", clarify: "Нужны уточнения", approved: "Одобрена", rejected: "Отклонена" };

export default function Application() {
  const { state, act, ready } = useStore();
  const router = useRouter();
  const app = state.application;
  const [f, setF] = useState({ name: app.name, contact: app.contact, area: app.area, links: app.links, experience: app.experience });

  useEffect(() => {
    if (ready && !state.wallet.signedIn) router.replace("/demo/login");
  }, [ready, state.wallet.signedIn, router]);
  useEffect(() => {
    setF({ name: app.name, contact: app.contact, area: app.area, links: app.links, experience: app.experience });
  }, [app.id, app.name, app.contact, app.area, app.links, app.experience]);

  const editable = app.status === "draft" || app.status === "clarify";
  const complete = Object.values(f).every((v) => v.trim().length > 1);
  const turn = app.status === "draft" || app.status === "clarify" || app.status === "rejected";

  const order: AppStatus[] = ["draft", "submitted", "review", "clarify", "approved"];
  const pos = order.indexOf(app.status);
  const lastAt = (s: AppStatus) => [...app.log].reverse().find((l) => l.status === s)?.at;

  return (
    <>
      <TopBar crumb={<>Заявка эмитента <b>{app.id}</b></>} />
      <main className="page grid g-side-main">
        <div className="card" style={{ alignSelf: "start" }}>
          <h4>Статус заявки</h4>
          <ol className="track">
            {STEPS.map((st) => {
              const i = order.indexOf(st.s);
              let cls = i < pos || (app.status === "approved" && st.s === "approved") ? "done" : "";
              if (st.s === app.status) cls = app.status === "approved" ? "done" : "now";
              if (app.status === "clarify" && st.s === "review") cls = "done";
              return (
                <li key={st.s} className={cls}>
                  {st.s === app.status ? <b>{st.label}</b> : st.label}
                  <span className="when">{st.s === "draft" ? (app.status === "draft" ? "ваш ход" : "") : lastAt(st.s) ?? ""}{st.s === "submitted" && lastAt("submitted") ? ` · номер ${app.id}` : ""}</span>
                </li>
              );
            })}
            {app.status === "clarify" && <li className="now"><b>Нужны уточнения</b><span className="when">{lastAt("clarify")} · ваш ход</span></li>}
            {app.status === "rejected" && <li className="now"><b>Отклонена</b><span className="when">{lastAt("rejected")}</span></li>}
          </ol>
          {app.previous && app.previous.length > 0 && <><div className="sep" /><h4>Прежние заявки</h4>{app.previous.map((p) => <p key={p.id} className="small" style={{ margin: "0 0 6px" }}><b>{p.id}</b> · отклонена {p.at}<br /><span className="muted">{p.reason}</span></p>)}</>}
          <div className="sep" />
          <p className="small muted" style={{ margin: 0 }}>Вход подписан кошельком в сети 8453. Эта подпись открывает только кабинет, выпуск она не разрешает.</p>
        </div>

        <div className="grid" style={{ alignContent: "start" }}>
          <div className="page-title" style={{ margin: 0 }}>
            <h3>Заявка эмитента<span className="dot">.</span></h3>
            <span className={`badge ${turn ? "turn" : app.status === "approved" ? "ok" : ""}`}>{LABEL[app.status]}{turn && app.status !== "rejected" ? " · ваш ход" : ""}</span>
          </div>

          {app.status === "clarify" && app.question && <div className="msg"><b>Вопрос от Licensr</b>{app.question}</div>}
          {app.status === "rejected" && (
            <div className="msg"><b>Заявка отклонена</b>{app.reason} Прежнее решение сохранено. Можно подать новую заявку со своим номером.
              <div style={{ marginTop: 10 }}><button className="btn sm primary" onClick={act.newApplication}>Новая заявка</button></div>
            </div>
          )}
          {app.status === "approved" && (
            <div className="markframe">
              <b style={{ fontSize: 17 }}>Заявка одобрена</b>
              <p className="small muted" style={{ margin: "6px 0 14px" }}>Проект «Агент, которому можно доверить деньги» открыт. Право выпуска появится после аккредитации пакета.</p>
              <div className="row"><Link className="btn signal" href="/demo">Открыть Студию</Link></div>
            </div>
          )}
          {(app.status === "submitted" || app.status === "review") && <div className="card small muted">Заявка у Licensr. Поля закрыты до решения. Решение и вопрос придут сюда.</div>}

          <form className="card grid g2" onSubmit={(e) => { e.preventDefault(); if (complete && editable) act.submitApplication(f); }}>
            <div className="field"><label htmlFor="name">Имя или организация</label><input id="name" className="ctl" readOnly={!editable} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Мария Орлова, Pay Audit Lab" /></div>
            <div className="field"><label htmlFor="contact">Контакт</label><input id="contact" className="ctl" readOnly={!editable} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} placeholder="почта или Telegram" /></div>
            <div className="field"><label htmlFor="area">Область экспертизы</label><input id="area" className="ctl" readOnly={!editable} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Платёжные агенты, x402" /></div>
            <div className="field"><label htmlFor="links">Ссылки</label><input id="links" className={`ctl ${app.status === "clarify" ? "hl" : ""}`} readOnly={!editable} value={f.links} onChange={(e) => setF({ ...f, links: e.target.value })} placeholder="методология, публикации" /></div>
            <div className="field" style={{ gridColumn: "1/-1" }}><label htmlFor="exp">Опыт</label><textarea id="exp" className={`ctl ${app.status === "clarify" ? "hl" : ""}`} readOnly={!editable} value={f.experience} onChange={(e) => setF({ ...f, experience: e.target.value })} placeholder="Что и кого вы проверяли" /></div>
            {editable && (
              <div style={{ gridColumn: "1/-1", display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" }}>
                {!complete && <span className="hint">Заполните все поля</span>}
                <button type="button" className="btn ghost" onClick={() => act.saveApplication(f)}>Сохранить черновик</button>
                <button type="submit" className="btn primary" disabled={!complete}>{app.status === "clarify" ? "Ответить и вернуть в очередь" : "Подать заявку"}</button>
              </div>
            )}
          </form>
        </div>
      </main>
    </>
  );
}
