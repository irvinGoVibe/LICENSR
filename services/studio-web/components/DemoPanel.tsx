"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { acceptingVersion, proposalState } from "@/lib/model";

// Plays the parties the issuer does not control: Licensr admin, the assistant over MCP,
// the stand and the certificant. Not part of the product UI.
export function DemoPanel() {
  const { state, act, ready } = useStore();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  if (!ready) return null;
  const a = state.application.status;
  const sub = state.submission.status;
  const running = state.certificants.some((c) => c.status === "running");
  const acc = acceptingVersion(state);
  const pool = acc === state.versionN ? state.intake.invites : state.released.find((v) => v.n === acc)?.invites ?? [];
  const freeInvite = pool.some((i) => i.status === "new");
  const issued = state.certificants.some((c) => c.status === "issued");
  const unsignaled = state.certificants.some((c) => c.status === "issued" && !c.signal);
  const pending = state.proposals.find((p) => p.status === "pending");
  const livePending = pending && proposalState(state, pending, Date.now()) === "live";
  const canPropose = state.mcp.some((c) => c.scopes.includes("project:propose"));

  return (
    <aside className={`demo ${open ? "" : "closed"}`} aria-label="Демо-панель">
      <header onClick={() => setOpen(!open)} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(!open)}>
        <span className="dotlive" /> <b>Демо</b> {open && <span style={{ color: "#A9AEB8", fontSize: 12 }}>чужие действия</span>}
        <span className="k">{open ? "свернуть" : "открыть"}</span>
      </header>
      {open && (
        <div className="body">
          <div>
            <h5>Licensr: заявка эмитента</h5>
            <div className="row">
              <button disabled={a !== "submitted"} onClick={act.adminReview}>Взять</button>
              <button disabled={a !== "review" && a !== "submitted"} onClick={act.adminClarify}>Уточнить</button>
              <button disabled={a !== "review" && a !== "submitted"} onClick={act.adminApprove}>Одобрить</button>
              <button disabled={a !== "review" && a !== "submitted"} onClick={act.adminReject}>Отклонить</button>
            </div>
          </div>
          <div>
            <h5>Ассистент по MCP</h5>
            <div className="row">
              <button disabled={a !== "approved" || state.mcp.length > 0} onClick={() => router.push("/demo/authorize?client=Claude")}>Claude подключается</button>
              <button disabled={a !== "approved" || !canPropose || !!livePending} title={canPropose ? undefined : "Нет клиента с правом project:propose"} onClick={act.mcpPropose}>propose_change</button>
              {pending && <button onClick={() => router.push(`/confirm/${pending.token}`)}>Открыть ссылку</button>}
            </div>
          </div>
          <div>
            <h5>Licensr: пакет</h5>
            <div className="row">
              <button disabled={sub !== "submitted"} onClick={act.adminTakePackage}>Взять</button>
              <button disabled={sub !== "submitted" && sub !== "review"} onClick={act.adminReturnPackage}>Вернуть</button>
              <button disabled={sub !== "submitted" && sub !== "review"} onClick={act.adminAccredit}>Аккредитовать</button>
            </div>
          </div>
          <div>
            <h5>Сертификант и стенд</h5>
            <div className="row">
              <button disabled={acc === null} onClick={() => act.agentArrives("address")}>Агент пришёл по адресу</button>
              <button disabled={acc === null || !freeInvite} onClick={() => act.agentArrives("invite")}>Агент открыл ссылку</button>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <button disabled={!running} onClick={() => act.finishAttestation("passed")}>Пройдена</button>
              <button disabled={!running} onClick={() => act.finishAttestation("failed")}>Не пройдена</button>
              <button disabled={!running} onClick={() => act.finishAttestation("insufficient")}>Мало данных</button>
            </div>
          </div>
          <div>
            <h5>Акцептор и надзор</h5>
            <div className="row">
              <button disabled={!issued} onClick={act.acceptorCheck}>Акцептор проверил</button>
              <button disabled={!unsignaled} onClick={act.raiseSignal}>Сигнал о нарушении</button>
            </div>
          </div>
          <div>
            <h5>Перейти к шагу</h5>
            <div className="row">
              <button onClick={() => { act.preset("veteran"); router.push("/demo"); }}>Опытный эмитент</button>
              <button onClick={() => { act.preset("approved"); router.push("/demo"); }}>Одобрен</button>
              <button onClick={() => { act.preset("ready"); router.push("/demo"); }}>Готов к подаче</button>
              <button onClick={() => { act.preset("accredited"); router.push("/demo"); }}>Аккредитован</button>
              <button onClick={() => { act.preset("intake"); router.push("/demo"); }}>Приём открыт</button>
              <button onClick={() => { act.reset(); router.push("/demo/login"); }}>Сначала</button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
