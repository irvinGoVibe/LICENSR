---
schema_version: 2
id: "DOC-0005"
project: "licensr"
kind: "reference"
title: "Контракт API сервиса сертификации"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/stories/story-0001-certification-module.md", "internal/wiki/product/features/feat-0003-certificate-lifecycle.md"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003"]
related_ids: ["STORY-0001", "DOC-0006", "DOC-0007"]
---

# Контракт API сервиса сертификации

## Назначение
HTTP API модуля сертификации: аккредитация эмитента, выпуск и отзыв сертификатов,
проверка по UID. Версия контракта — `v0`, черновик. Реализован в
[`services/certification/`](../../../../services/certification/README.md) (STORY-0001), не развёрнут.
Consumers: Licensr (admin), эмитенты, акцепторы. Записи — по [схемам EAS](eas-schemas.md).

## Общие правила
- JSON в UTF-8. Адреса — hex `0x…`, хеши — `bytes32` hex, время — Unix-секунды.
- Admin-методы требуют `Authorization: Bearer <ADMIN_TOKEN>`.
- Методы эмитента защищены его EIP-712 подписью делегированной записи EAS
  (`signDelegatedAttestation` / `signDelegatedRevocation` из EAS SDK). Подпись
  покрывает ровно те поля, которые сервис отправит в EAS.
- `nonce` подписи берётся из `EAS.getNonce(issuer)` в момент подписи и в запрос не входит:
  сервис читает его сам. Если `nonce` сменился до отправки — `invalid_signature`, нужно подписать заново.
  Поля записи, не переданные в запросе: `value: 0`, `revocable: true`.
- Транзакцию отправляет и оплачивает Licensr; `attester` записи — подписавший эмитент.
- Ответ на запись возвращается после подтверждения транзакции.

Ошибка: `{"error": {"code": "…", "message": "…"}}`.

| HTTP | `code` | Когда |
|---|---|---|
| 400 | `invalid_request` | Нет поля или неверный формат |
| 401 | `unauthorized` | Нет или неверный admin-токен |
| 403 | `invalid_signature` | Подпись не сходится с данными или `issuer` |
| 403 | `issuer_not_accredited` | Эмитент не совпадает с `recipient` аккредитации или не подписал родительскую запись |
| 404 | `not_found` | UID не существует или схема не наша |
| 422 | `report_not_passed` | Исход отчёта не `passed` |
| 422 | `report_mismatch` | Данные отчёта не совпадают с данными сертификата |
| 422 | `parent_invalid` | Родительская запись отозвана, истекла или вне области |
| 502 | `chain_unavailable` | RPC или EAS не отвечает |

## Методы

### `POST /accreditations` — admin
```json
{ "issuer": "0x…", "methodologyId": "string", "scope": "string", "expiresAt": 0 }
```
`201 { "uid": "0x…", "txHash": "0x…" }`. Подписывает Licensr.

### `POST /accreditations/:uid/revoke` — admin
`200 { "uid": "0x…", "txHash": "0x…" }`.

### `POST /master-certificates` — эмитент
```json
{
  "accreditationUid": "0x…",
  "assessmentId": "string", "assessmentVersion": "string", "assessmentHash": "0x…",
  "scope": "string", "expiresAt": 0,
  "issuer": "0x…", "signature": { "v": 0, "r": "0x…", "s": "0x…" }, "deadline": 0
}
```
Сервис проверяет: аккредитация действительна, её `recipient` = `issuer`, `scope` равен её области.
`201 { "uid": "0x…", "txHash": "0x…" }`.

### `POST /agent-certificates` — эмитент
```json
{
  "masterCertificateUid": "0x…",
  "report": { "assessmentId": "…", "assessmentVersion": "…", "agentId": "…", "codeDigest": "0x…", "outcome": "passed" },
  "agentId": "string", "codeDigest": "0x…", "presentationKey": "0x…", "expiresAt": 0,
  "issuer": "0x…", "signature": { "v": 0, "r": "0x…", "s": "0x…" }, "deadline": 0
}
```
Сервис проверяет: `report.outcome = passed`; `agentId`, `codeDigest` и версия аттестации
совпадают с отчётом и Master Certificate; Master Certificate действителен и подписан `issuer`.
`reportHash` = `keccak256` канонического JSON отчёта (ключи по алфавиту, без пробелов).
Отчёт в MVP — тестовый JSON; сервис его не хранит.
`201 { "uid": "0x…", "txHash": "0x…", "reportHash": "0x…" }`.

### `POST /revocations` — эмитент
```json
{ "uid": "0x…", "issuer": "0x…", "signature": { "v": 0, "r": "0x…", "s": "0x…" }, "deadline": 0 }
```
Только для Master Certificate и Agent Certificate, `attester` которых = `issuer`.
`200 { "uid": "0x…", "txHash": "0x…" }`.

### `GET /certificates/:uid/verify?scope=` — публичный
`200` для любого найденного сертификата агента, включая недействительный:
```json
{
  "status": "valid | expired | revoked | out_of_scope | invalid_chain",
  "failedLink": "accreditation | master | agent | null",
  "reason": "string | null",
  "issuer": "0x…", "scope": "string",
  "agent": { "agentId": "…", "codeDigest": "0x…", "presentationKey": "0x…" },
  "assessment": { "id": "…", "version": "…", "hash": "0x…" },
  "chain": {
    "accreditation": { "uid": "0x…", "expiresAt": 0, "revokedAt": 0 },
    "master": { "uid": "0x…", "expiresAt": 0, "revokedAt": 0 },
    "agent": { "uid": "0x…", "expiresAt": 0, "revokedAt": 0, "reportHash": "0x…" }
  }
}
```
Правила проверки — в [STORY-0001](../../stories/story-0001-certification-module.md#сценарии).
Порядок статусов при нескольких нарушениях: `invalid_chain` → `revoked` → `expired` → `out_of_scope`.
При `invalid_chain` поля отсутствующих или чужих звеньев — `null`. `out_of_scope` из-за `?scope=` даёт `failedLink: null`,
из-за расхождения области Master Certificate и аккредитации — `failedLink: master`.

## Основания и ограничения
Контракт выведен из STORY-0001; реализация проверена локальными тестами без сети, в сети (Base mainnet) не проверена. Совместимость не гарантируется до `v1`.
Предъявление с подписанным HTTP-запросом сюда не входит ([FEAT-0004](../../product/features/feat-0004-certificate-consumption.md)).
