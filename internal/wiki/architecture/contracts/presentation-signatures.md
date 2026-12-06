---
schema_version: 2
id: "DOC-0008"
project: "licensr"
kind: "reference"
title: "Предъявление сертификата: подпись HTTP-запросов (RFC 9421)"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-06"
verified_at: null
sources: ["https://www.rfc-editor.org/rfc/rfc9421.html", "https://www.rfc-editor.org/rfc/rfc9530.html", "https://ethereum-magicians.org/t/erc-8128-signed-http-requests-with-ethereum/27515", "https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth", "https://developer.visa.com/capabilities/trusted-agent-protocol/overview"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0002", "FEAT-0004"]
related_ids: ["DEC-0001", "DOC-0002", "DOC-0005", "DOC-0006"]
---

# Предъявление сертификата: подпись HTTP-запросов (RFC 9421)

## Назначение

Как сертификант предъявляет Agent Certificate и как акцептор проверяет, что запрос
отправил именно держатель сертификата. Версия контракта — `v0`, черновик.
**Состояние на 06.12.2026.** Проверка у акцептора и подпись на стороне агента
реализованы локально в пилоте [`services/acceptor-gate`](../../../../services/acceptor-gate/README.md):
восемь шагов ниже, 18 тестов, демо против живого API Licensr. Не выкачено. Стенд
протокол пока не использует.

Consumers: агенты (подпись), акцепторы (проверка), стенд Licensr как учебный
акцептор ([DEC-0001](../../decisions/dec-0001-agent-manifest-and-black-box-assessment.md)).

## Основа

- [RFC 9421 HTTP Message Signatures](https://www.rfc-editor.org/rfc/rfc9421.html) —
  подпись выбранных частей HTTP-запроса; передаётся в заголовках `Signature-Input`
  и `Signature`.
- [RFC 9530 Digest Fields](https://www.rfc-editor.org/rfc/rfc9530.html) — заголовок
  `Content-Digest` с хешем тела; подписывается вместо самого тела.
- Ключ — Ethereum-аккаунт (secp256k1), потому что ключ предъявления хранится в
  `recipient` Agent Certificate как адрес ([схемы EAS](eas-schemas.md)).
  Формат `keyid` и подписи следует черновику
  [ERC-8128 «Signed HTTP Requests with Ethereum»](https://ethereum-magicians.org/t/erc-8128-signed-http-requests-with-ethereum/27515).
  ERC-8128 ещё в обсуждении: точный формат сверить со спецификацией при реализации.
- Тот же механизм RFC 9421 используют
  [Cloudflare Web Bot Auth](https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth)
  и [Visa Trusted Agent Protocol](https://developer.visa.com/capabilities/trusted-agent-protocol/overview);
  они отличаются только источником публичного ключа.

Подпись связывает запрос с сертификатом: акцептору не нужно заранее регистрировать
агента. Публичный ключ он берёт из сертификата, а предъявить сертификат может только
держатель приватного ключа.

## Запрос агента

```http
POST /tasks HTTP/1.1
Host: api.acceptor.example
Content-Type: application/json
Content-Digest: sha-256=:X48E9qOokqqrvdts8nOJRJN3OWDUoyWxBf7kbu9DBPE=:
Licensr-Certificate: 0x<UID Agent Certificate>
Signature-Input: licensr=("@method" "@authority" "@request-target" "content-digest" "licensr-certificate");created=1765000000;nonce="7f3k9a1c";keyid="erc8128:8453:0x<presentationKey>"
Signature: licensr=:<подпись>:

{"task": "…"}
```

- **[cert-header]** Агент передаёт UID своего Agent Certificate в заголовке `Licensr-Certificate`.
- **[covered-components]** Подпись с меткой `licensr` покрывает `@method`, `@authority`, `@request-target` и `licensr-certificate`; при непустом теле — также `content-digest`. Запрос, где подписан не весь этот набор, отклоняется.
- **[signature-params]** Параметры подписи обязательны: `created` (Unix-время), `nonce` (одноразовая строка, не короче 16 символов) и `keyid` в форме `erc8128:<chainId>:<address>`. `chainId` равен сети реестра сертификатов (Base mainnet, `8453`).
- **[body-digest]** `Content-Digest` вычисляется по RFC 9530 алгоритмом `sha-256` и совпадает с хешем полученного тела.

## Проверка у акцептора

Шаги выполняются по порядку; первый провал останавливает проверку.

| # | Проверка | Ошибка |
|---|---|---|
| 1 | Есть `Signature-Input`, `Signature` с меткой `licensr` и `Licensr-Certificate`; набор компонентов и параметров полный | `401 signature_missing` |
| 2 | `Content-Digest` совпадает с телом | `401 digest_mismatch` |
| 3 | `created` не старше 300 секунд и не в будущем больше чем на 30 секунд | `401 signature_expired` |
| 4 | Пара `keyid` + `nonce` не встречалась за последние 300 секунд | `401 replayed` |
| 5 | Подпись над signature base восстанавливается в адрес из `keyid` | `401 signature_invalid` |
| 6 | Цепочка сертификата действительна: `GET /certificates/:uid/verify` или прямое чтение EAS ([контракт API](certification-api.md)) | `403` с её статусом: `revoked`, `expired`, `out_of_scope`, `invalid_chain` |
| 7 | `recipient` Agent Certificate равен адресу из `keyid` | `403 key_mismatch` |
| 8 | Сертификат проходит политику акцептора: доверенные Master Certificate и минимальные оценки | `403 policy_denied` |

- **[verify-order]** Акцептор допускает запрос только после успешных шагов 1–8; ответ об ошибке содержит код из таблицы.
- **[key-binding]** Запрос, подписанный ключом, отличным от `recipient` предъявленного сертификата, отклоняется как `key_mismatch`, даже если подпись сама по себе верна.
- **[replay-window]** Акцептор хранит пары `keyid` + `nonce` не меньше окна свежести (300 секунд) и отклоняет повтор.

Шаги 1–5 не требуют сети и выполняются до обращения к реестру. Политика акцептора
(шаг 8) — его решение ([FEAT-0004](../../product/features/feat-0004-certificate-consumption.md)).
Для платного x402 API проверка выполняется до ответа `402`.

## Стенд как учебный акцептор

- **[stand-same-protocol]** На аттестации агент обращается к стенду по этому же протоколу. Вместо `Licensr-Certificate` он передаёт `Licensr-Application: <ID заявки>`, а `keyid` должен совпадать с ключом предъявления из заявки.
- **[stand-results-signed]** Результаты задач агент отправляет на стенд подписанными запросами. Поэтому каждый результат в отчёте подписан ключом предъявления ([FEAT-0002](../../product/features/feat-0002-evaluation-and-calibration.md)).

## Решения пилота

Приняты в [`services/acceptor-gate`](../../../../services/acceptor-gate/README.md#допущения-пилота)
и требуют согласования:

- **[pilot-signing]** Подпись — EIP-191 `personal_sign` над signature base RFC 9421;
  в `Signature` передаются 65 байт подписи как sf-binary.
- **[pilot-unknown-uid]** UID, которого нет в реестре, отклоняется на шаге 6 как `403 invalid_chain`.
- **[pilot-unavailable]** Если статус сертификата получить нельзя, ответ — `503 verification_unavailable`
  с `Retry-After`, допуск откладывается (как в `[pilot-gate]` контракта SDK акцептора, PR #55).
- **[pilot-nonce]** Пара `keyid` + `nonce` резервируется на шаге 4 до любых ожиданий, чтобы
  параллельные копии одного запроса не прошли все; неверная подпись на шаге 5 снимает резерв.

Not decided: [erc8128-format] Совпадает ли формат подписи пилота с ERC-8128 после его принятия?

## Вне MVP

- Подпись ответов акцептора и агента-сервиса (RFC 9421 это позволяет).
- Смарт-аккаунты (ERC-1271) и ключи не на secp256k1.
- Публикация ключа в `/.well-known/http-message-signatures-directory` для совместимости
  с Cloudflare Web Bot Auth.

Поведение при недоступном реестре на шаге 6 не решено: `FEAT-0004/verification-unavailable`.
