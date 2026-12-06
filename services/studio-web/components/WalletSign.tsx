"use client";

import { Modal } from "./Modal";

// Mock of the issuer's wallet showing an EIP-712 typed-data request.
export function WalletSign({ title, fields, onSign, onCancel }: { title: string; fields: [string, string][]; onSign: () => void; onCancel: () => void }) {
  return (
    <Modal label="Подпись в кошельке" className="modal wallet" onClose={onCancel}>
      <h3>Подпись типизированных данных</h3>
      <p style={{ color: "#A9AEB8", margin: "0 0 12px", fontSize: 13 }}>studio.licensr.xyz · Base · eth_signTypedData_v4</p>
      <p style={{ margin: "0 0 8px", fontWeight: 600 }}>{title}</p>
      <dl className="kv" style={{ gridTemplateColumns: "130px 1fr", fontSize: 12.5 }}>
        {fields.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd className="mono" style={{ fontSize: 12 }}>{v}</dd></div>)}
      </dl>
      <p style={{ color: "#A9AEB8", fontSize: 12.5, margin: "14px 0 0" }}>Сверьте поля с кабинетом. Подпись бесплатна, транзакцию отправляет Licensr.</p>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn" style={{ flex: 1, justifyContent: "center" }} onClick={onCancel}>Отклонить</button>
        <button className="btn signal" style={{ flex: 1, justifyContent: "center" }} onClick={onSign}>Подписать</button>
      </div>
    </Modal>
  );
}
