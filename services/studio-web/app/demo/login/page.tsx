"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { TopBar } from "@/components/Shell";
import { ADDRESS } from "@/lib/model";
import { Modal } from "@/components/Modal";

export default function Login() {
  const { state, act, ready } = useStore();
  const router = useRouter();
  const [wallet, setWallet] = useState(false);
  const nonce = "k8Hq2vXa91";

  useEffect(() => {
    if (ready && state.wallet.signedIn) router.replace(state.application.status === "approved" ? "/demo" : "/demo/application");
  }, [ready, state.wallet.signedIn, state.application.status, router]);

  const message = `studio.licensr.xyz wants you to sign in with your Ethereum account:
${ADDRESS}

Вход в кабинет эмитента Licensr. Подпись не разрешает выпуск сертификатов.

URI: https://studio.licensr.xyz
Chain ID: 8453
Nonce: ${nonce}
Expiration Time: через 5 минут`;

  return (
    <>
      <TopBar crumb={<>Кабинет эмитента</>} />
      <div className="center">
        <div className="panel">
          <h1>Вход эмитента<span className="dot">.</span></h1>
          <p className="lead">Подключите обычный кошелёк в Base mainnet и подпишите запрос. Пароля и почты нет: кабинет узнаёт вас по адресу.</p>
          {!state.wallet.address ? (
            <button className="btn primary" style={{ width: "100%", justifyContent: "center", height: 40 }} onClick={act.connectWallet}>Подключить кошелёк</button>
          ) : (
            <>
              <div className="row" style={{ marginBottom: 12 }}><span className="net main">Base mainnet · 8453</span><span className="addr">{ADDRESS.slice(0, 6)}…{ADDRESS.slice(-4)}</span><button className="linkish" onClick={act.signOut}>сменить</button></div>
              <div className="sigbox">{message}</div>
              <button className="btn primary" style={{ width: "100%", justifyContent: "center", height: 40, marginTop: 14 }} onClick={() => setWallet(true)}>Подписать вход</button>
            </>
          )}
          <p className="hint" style={{ marginTop: 16 }}>Приглашение и самостоятельная регистрация ведут в одну форму заявки. Смарт-аккаунты (ERC-1271) появятся после MVP.</p>
        </div>
      </div>
      {wallet && (
        <Modal label="Запрос подписи" className="modal wallet" onClose={() => setWallet(false)}>
          <div>
            <h3>Запрос подписи</h3>
            <p style={{ color: "#A9AEB8", margin: "0 0 12px", fontSize: 13 }}>studio.licensr.xyz · Base</p>
            <div className="sigbox" style={{ maxHeight: 180, overflow: "auto" }}>{message}</div>
            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn" style={{ flex: 1, justifyContent: "center" }} onClick={() => setWallet(false)}>Отклонить</button>
              <button className="btn signal" style={{ flex: 1, justifyContent: "center" }} onClick={() => { setWallet(false); act.signIn(); }}>Подписать</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
