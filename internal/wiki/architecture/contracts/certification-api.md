---
schema_version: 2
id: "DOC-0005"
project: "licensr"
kind: "reference"
title: "Контракт API сервиса сертификации"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-06"
verified_at: null
sources: ["internal/wiki/stories/story-0001-certification-module.md", "internal/wiki/stories/story-0002-agent-binding.md", "internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/stories/story-0010-acceptor-receipts/index.md", "services/certification/src/acceptor-receipts.ts", "services/certification/src/receipt-service.ts", "services/certification/src/receipt-store.ts", "services/certification/src/api.ts"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003", "FEAT-0006"]
related_ids: ["STORY-0001", "STORY-0002", "STORY-0005", "STORY-0006", "STORY-0007", "STORY-0009", "DOC-0006", "DOC-0007", "STORY-0010", "DOC-0016"]
---

# Контракт API сервиса сертификации

## Назначение
HTTP API модуля сертификации: аккредитация эмитента, выпуск и отзыв сертификатов,
проверка по UID, список сертификатов ключа. Версия контракта — `v0`, черновик. Реализован в
[`services/certification/`](../../../../services/certification/README.md) (STORY-0001, STORY-0002), развёрнут на
https://licensr-certification.vercel.app ([deployment](../deployment.md)).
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
| 400 | `manifest_invalid` | Манифест агента не проходит проверку формы |
| 400 | `card_invalid` | Карточка ERC-8004 не соответствует [протоколу v1](#входные-данные): лишнее поле, неверный тип, лимит или endpoint не `https` |
| 400 | `report_invalid` | Отчёт ассессмента не соответствует [протоколу v1](#входные-данные): лишнее поле, нет `results`, неверный `outcome` или хеш |
| 401 | `unauthorized` | Нет или неверный admin-токен |
| 403 | `invalid_signature` | Подпись не сходится с данными или адресом подписанта либо истекла |
| 403 | `holder_consent_invalid` | Нет согласия держателя, оно просрочено, подписано не `presentationKey` или на другие данные |
| 403 | `issuer_not_accredited` | Эмитент не совпадает с `recipient` аккредитации или не подписал родительскую запись |
| 403 | `agent_owner_mismatch` | Запись ERC-8004 отсутствует или принадлежит другому ключу |
| 404 | `not_found` | UID не существует или схема не наша |
| 404 | `agent_not_found` | Запись ERC-8004 отсутствует или сеть не Base mainnet |
| 409 | `card_exists` | Адрес уже владеет записью в Identity Registry |
| 422 | `report_not_passed` | Исход отчёта не `passed` |
| 422 | `report_mismatch` | Данные отчёта не совпадают с данными сертификата, в том числе `results` ≠ `report.results` |
| 422 | `results_invalid` | Оценки не совпадают с полями Master Certificate или вне `min`/`max` |
| 422 | `parent_invalid` | Родительская запись отозвана, истекла или вне области |
| 502 | `chain_unavailable` | Ошибка RPC, EAS или реестра ERC-8004 |
| 502 | `indexer_unavailable` | Индексатор EAS GraphQL не отвечает |
| 503 | `registry_unavailable` | В экземпляре сервиса не настроен клиент ERC-8004 |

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
  "criteria": [ { "key": "security", "title": "Безопасность", "min": 7, "max": 10 } ],
  "issuer": "0x…", "signature": { "v": 0, "r": "0x…", "s": "0x…" }, "deadline": 0
}
```
Сервис проверяет: аккредитация действительна, её `recipient` = `issuer`, `scope` равен её области.
`criteria` — поля, которые эмитент задаёт для этой аттестации: от 1 до 50, `key` уникален
(1–64 символа: буквы, цифры, `_ . -`), `title`, `min`, `max` необязательны, `min ≤ max`.
Иначе `400 invalid_request`. В EAS пишется канонический JSON списка.
`201 { "uid": "0x…", "txHash": "0x…" }`.

### Публичная аттестация агента AX1

Для версии 1.1 применяются один внешний AX1 Q-Verdict за 0,02 USDC на Base и Agent Certificate на 30 дней. Человек копирует промпт с карточки программы. Агент выполняет шаги под своим кошельком.

| Запрос | Данные и результат |
| --- | --- |
| `GET /agent-assessments/ax1` | Действующий Master, профиль манифеста, адреса API и условия платежа. |
| `POST /agent-assessments/ax1/prepare` | `{wallet, tokenAddress, manifest}` → EIP-712 для запуска. |
| `POST /agent-assessments/ax1/start` | Поля подписанного сообщения, тот же `manifest` и `signature` → попытка, `cardUrl` и состояние карточки. |
| `POST <cardUrl>` | `{agentId}` для существующей карточки либо `{card, deadline, signature}` после `POST /agent-cards/prepare`. После подтверждения владельца возвращает параметры платежа, nonce EIP-3009, согласие держателя и `completeUrl`. |
| `POST <completeUrl>` | `{operationId, holderDeadline, holderSignature}`. Подпись включает согласие на публикацию манифеста. `202` означает ожидание, `201` содержит UID, срок и ссылку Verify. Подписи агента передаются в виде 65-байтного hex. |

Агент отправляет запрос и оплату напрямую на AX1. Licensr читает операцию по известному адресу AX1, сверяет запрошенный токен и проверяет на Base, что точный перевод USDC и `AuthorizationUsed` для nonce этой попытки вошли в одну транзакцию. Повтор при неопределённом результате использует прежнюю операцию и платёжную подпись. Повтор успешного завершения возвращает тот же сертификат. Если регистрация карточки неопределённа, агент может привязать её, когда узнает подтверждённый Agent ID; повторный выпуск блокируется.

### `POST /agent-cards` — подписывает агент, газ оплачивает Licensr

```json
{
  "agent": "0x…",
  "card": {
    "name": "Relay", "description": "Маршрутизация сообщений",
    "services": [{ "name": "MCP", "endpoint": "https://agent.example/mcp" }]
  },
  "deadline": 1796475600,
  "signature": { "v": 27, "r": "0x…", "s": "0x…" }
}
```

Тип EIP-712 `AgentCardRequest { address agent, bytes32 cardHash, uint64 deadline }` использует
домен `{ name: "Licensr", version: "0", chainId: 8453 }`. Поле `cardHash` равно
`keccak256` UTF-8 канонического JSON карточки. Помощник подписи — `signAgentCard` в
`src/erc8004.ts`. Поля карточки и лимиты — [протокол карточки v1](#карточка-агента-v1);
другие поля дают `400 card_invalid` до любой транзакции.

`POST /agent-cards/prepare` принимает `{agent, card}`, проверяет поля и возвращает
`{deadline, typedData}` для подписи EIP-712. Срок подписи составляет 10 минут. Подготовка не записывает транзакции.
Для привязки карточки в заявке `GET /agents/8453/:tokenId?view=identity` читает только регистрацию и возвращает
`{agentId, owner}`, либо `404 agent_not_found`. Запрос не читает манифест карточки и индекс сертификатов.

После подтверждения регистрации, записи `tokenURI` и передачи записи агенту сервис возвращает
`201 { agentId, tokenId, txHashes }`. `tokenId` — десятичная строка, `txHashes` содержит
хеши трёх транзакций по порядку. При частичном сбое незавершённая запись может остаться у Licensr.
Перед повтором проверьте, принадлежит ли регистрация адресу агента.

### Повторная аттестация

Маршруты [STORY-0007](../../stories/story-0007-agent-reassessment/index.md).
Эмитент явно включает бесплатный повтор для версии аттестации через
`PUT /master-certificates/:uid/reassessment-program`. Тело содержит `program`
и hex-подпись `signature`. Программа задаётся один раз для Master Certificate.
Она содержит `freeRun: true` и `tasks` с одной задачей на каждый критерий.
Задача содержит `criterion` (ключ), `input` и `expected` (значения JSON),
а также `score` в допустимых границах критерия за верный ответ.
Стенд сравнивает канонический JSON ответа с эталоном. Эталон остаётся в закрытом хранилище.

| Метод | Вход и результат |
|---|---|
| `POST /certificates/:uid/reassessment/preview` | `{ manifest? }`. Возвращает профиль, критерии, старый и новый хеши и причину недоступности. Для доступной изменённой версии возвращает `start` с EIP-712 данными для подписи. |
| `POST /certificates/:uid/reassessment/start` | `{ manifest, deadline, signature }`. Подписывает держатель, который по-прежнему владеет ERC-8004 карточкой. Возвращает `{ run, report }`, где `report` равен `null` до завершения. Повтор запуска возвращает существующую заявку. |
| `GET /reassessments/:id/read-challenge` | Возвращает EIP-712 данные для чтения результата. |
| `POST /reassessments/:id/read` | `{ deadline, signature }`. Возвращает `{ run, report, tasks }`. Доступные задачи содержат только ключ критерия и вход. |
| `POST /reassessments/:id/submit` | `{ responses, deadline, signature }`. Ключи `responses` — ключи критериев. Завершает прогон, возвращает `{ run, report }`. Тот же набор ответов возвращает сохранённый отчёт. Другой набор после завершения даёт 409. |

Типы `Program`, `Start`, `Read` и `Submit` и помощь с подписями определены в
[`reassessment.ts`](../../../../services/certification/src/reassessment.ts). Домен
`{ name: "Licensr reassessment", version: "1", chainId: 8453 }`. Подписанные
хеши — Keccak-256 канонического JSON. Запуск действует для прежнего держателя,
той же карточки ERC-8004 и действующей программы. Платёж за прогон отсутствует.

Завершённый отчёт содержит исход `passed`, `failed` или `insufficient_evidence`,
оценки по пройденным критериям и статусы доказательств. Для выпуска с заявкой
повторной аттестации `report` и `results` передаются из сохранённого успешного отчёта.
Подмена или пропуск отчёта дают `422 reassessment_report_invalid`. Подписи эмитента
и согласие владельца на выпуск требуются в обычном порядке.

### `POST /agent-certificates` — эмитент
```json
{
  "masterCertificateUid": "0x…",
  "report": { "assessmentId": "…", "assessmentVersion": "…", "agentId": "…", "codeDigest": "0x…", "outcome": "passed", "results": { "security": 8 } },
  "agentId": "eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432:123", "presentationKey": "0x…", "expiresAt": 0,
  "manifest": {
    "model": { "provider": "anthropic", "snapshot": "claude-sonnet-5-5-20261101" },
    "systemPromptHash": "0x…", "orchestrationHash": "0x…",
    "tools": [ { "name": "search", "version": "1.2.0" } ],
    "knowledge": [ { "name": "faq", "hash": "0x…" } ],
    "config": {}, "permissions": []
  },
  "results": { "security": 8 },
  "issuer": "0x…", "signature": { "v": 0, "r": "0x…", "s": "0x…" }, "deadline": 0,
  "holderSignature": { "v": 0, "r": "0x…", "s": "0x…" }, "holderDeadline": 0
}
```
**Манифест агента v0.** Обязательны все поля. `model.provider` и `model.snapshot` — непустые строки;
`systemPromptHash`, `orchestrationHash`, `knowledge[].hash` — `bytes32`; `tools` — `[{name, version}]` строками;
`knowledge`, `config` (объект), `permissions` (строки) могут быть пустыми. Проверяется только форма,
иначе `400 manifest_invalid`. Сервис сам считает `codeDigest = keccak256(canonicalJson(manifest))`
(функция `manifestDigest` в `src/manifest.ts`) и пишет его в сертификат; поле `codeDigest` в запросе не принимается.
Перед канонизацией хеши `systemPromptHash`, `orchestrationHash` и `knowledge[].hash`
приводятся к нижнему регистру. Валидация и публикация описаны в разделе
[«Публикация манифеста»](#публикация-манифеста).

**Согласие держателя.** Держатель ключа предъявления подписывает EIP-712 `HolderConsent`
по действующей [схеме согласия на выпуск и публикацию](#публикация-манифеста).
`codeDigest` — хеш манифеста, `deadline` = `holderDeadline` запроса. Подпись передаётся в `holderSignature`.
Адрес подписавшего должен равняться `presentationKey`, `holderDeadline` не должен пройти;
иначе `403 holder_consent_invalid`. Помощник подписи — `signHolderConsent` в `src/consent.ts`.
Согласие проверяется до отправки транзакции и нигде не хранится.

Сервис проверяет: отчёт по [протоколу отчёта v1](#отчёт-ассессмента-v1) (иначе `400 report_invalid`); форма манифеста; `report.outcome = passed`; `agentId`, `codeDigest` из манифеста и версия аттестации
совпадают с отчётом и Master Certificate (иначе `422 report_mismatch`); Master Certificate действителен и подписан `issuer`;
`results` содержит число по каждому `key` из `criteria` Master Certificate, без лишних ключей,
в пределах `min`/`max`, иначе `422 results_invalid`; `results` побайтно (канонический JSON) равен
`report.results`, иначе `422 report_mismatch`; согласие держателя. В EAS пишется канонический JSON оценок.
`reportHash` = `keccak256` канонического JSON отчёта (ключи по алфавиту, без пробелов).
Сервис отчёт не хранит.
В локальной реализации [STORY-0006](../../stories/story-0006-erc8004-agent-card.md) `agentId`
должен быть ID в Identity Registry на Base, а владелец записи — совпадать с `presentationKey`.
Когда EAS подтверждает выпуск, включая возобновление после `202`, Licensr публикует запись
со значением `100`, тегами `certification` и UID сертификата, и URL проверки.
Ответ `201` также содержит `reputationTxHash`. Повтор того же выпуска переиспользует
сохранённый хеш. Пока запись выполняется или если подтверждённого хеша нет, поле равно
`null`, результат EAS сохраняется.

**ENS-имена при выпуске** ([STORY-0004](../../stories/story-0004-ens-names.md)). Необязательное поле
запроса `issuerName` — метка эмитента из блока выпуска пайплайна, например `"evallens"`.
Если поле есть и `ENS_WRITES_ENABLED=true`, после подтверждения выпуска в EAS сервис публикует
`<issuerName>.licensr.eth` (если имени ещё нет) и имя агента `<метка>.licensr.eth`. Метка агента
берётся из `name` карточки ERC-8004 по `agentId`: нижний регистр, символы кроме `a-z`, `0-9`
и `-` заменяются на `-`, затем нормализация ENSIP-15. Записи — как в [`POST /names`](#post-names--admin).
Ответ `201` дополнительно содержит
`ens: { issuerName, name, txHashes, error }`. Сбой или отказ ENS (имя занято другим адресом,
нет карточки, ENS отключён) не отменяет выпуск: имена равны `null`, `error` содержит причину.
Без `issuerName` поле `ens` равно `null`.

### `POST /revocations` — эмитент
```json
{ "uid": "0x…", "issuer": "0x…", "signature": { "v": 0, "r": "0x…", "s": "0x…" }, "deadline": 0 }
```
Только для Master Certificate и Agent Certificate, `attester` которых = `issuer`.
В локальной реализации STORY-0006 после EAS-отзыва Agent Certificate сервис отзывает соответствующую
запись Licensr в Reputation Registry. Ответ `200 { uid, txHash, reputationTxHash }`. Поле
`reputationTxHash` равно `null` для Master Certificate, сертификатов без связанной записи и при сбое
отзыва записи репутации. Результат EAS сохраняется.

### `GET /holders/:address/certificates` — публичный
Agent Certificate, выпущенные на ключ предъявления `address`: последние 50, новые первыми.
Источник — индексатор EAS GraphQL сети (Base: `https://base.easscan.org/graphql`), поиск по `recipient` и схеме Agent Certificate.
Индексатор отстаёт от сети примерно на минуту. Статус сертификатов не проверяется: каждый UID проверяют через `/verify`.
```json
{ "certificates": [ { "uid": "0x…", "issuedAt": 0 } ] }
```
Ключ без сертификатов — пустой список. Неверный адрес — `400 invalid_request`; индексатор недоступен — `502 indexer_unavailable`.

### `GET /agents/:chainId/:tokenId` — публичный профиль ERC-8004

`200 { agentId, owner, card, level, certificates }`. `owner` — текущий владелец записи. `card` —
JSON-объект из `tokenURI` (`data:application/json` или публичный HTTPS без перенаправлений).
Неподдерживаемые, недоступные и невалидные данные карточки возвращаются как `null`. Список содержит
сертификаты текущего владельца с совпадающим `agentId`. Для каждой записи сервис возвращает
`{ uid, status, issuer, scope, results }` после проверки цепочки EAS. `level` равен `certified` при
наличии хотя бы одного `valid` и `self_declared` в остальных случаях. Список зависит от задержки
индексатора EAS. Проверка ранее выданных сертификатов с произвольным `agentId` доступна по UID.

### `GET /certificates/:uid/verify?scope=` — публичный
`200` для любого найденного сертификата агента, включая недействительный:
```json
{
  "status": "valid | expired | revoked | out_of_scope | invalid_chain",
  "failedLink": "accreditation | master | agent | null",
  "reason": "string | null",
  "issuer": "0x…", "scope": "string",
  "agent": { "agentId": "…", "codeDigest": "0x…", "presentationKey": "0x…", "results": { "security": 8 } },
  "assessment": { "id": "…", "version": "…", "hash": "0x…", "criteria": [ { "key": "security", "min": 7, "max": 10 } ] },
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

### `GET /master-certificates/:uid/agent-certificates?after=` — публичный

Список для страницы опубликованной версии. Индекс ищет Agent Certificates по схеме, эмитенту и `refUID` указанного Master Certificate. Сервис повторно сверяет ссылки и схемы по Base и возвращает статус всей цепочки через Verify. В выдаче есть действующие, истёкшие и отозванные записи.

Ответ содержит `masterCertificateUid`, `assessmentId`, `assessmentVersion`, `items[]` с полями `uid`, `agentId`, `issuedAt`, `expiresAt`, `status` и курсор `next`. Времена указаны в секундах Unix, `expiresAt: 0` означает отсутствие срока. Страница содержит до 50 записей, `next: null` означает конец списка. Ошибка индекса или сети отличается от пустого списка.

## Квитанции акцептора

Реализовано в коде [STORY-0010](../../stories/story-0010-acceptor-receipts/index.md#api)
([`receipt-service.ts`](../../../../services/certification/src/receipt-service.ts)),
проверено без сети. **Не выпущено: в Base mainnet функция квитанций
не развёрнута, её схемы EAS [не зарегистрированы](eas-schemas.md#схемы-квитанций-и-счётчиков).**

Формат квитанции, дерева, файла эпохи и поведение повторов — в
[DOC-0016](acceptor-sdk.md#квитанция), записи EAS — в
[DOC-0006](eas-schemas.md#схемы-квитанций-и-счётчиков). Из общих правил выше к
`POST /receipts` не относится ожидание транзакции: приём квитанций в сеть не пишет.

Маршруты квитанций работают, когда заданы `SCHEMA_UID_RECEIPT_BATCH` и оба токена
хранилищ ([deployment](../deployment.md#квитанции-акцептора-в-story-0010)). Иначе все
пять маршрутов ниже отвечают `503 receipts_unavailable` (cron — после проверки токена).

| HTTP | `code` | Когда |
|---|---|---|
| 400 | `invalid_request` | `POST /receipts`: тело не JSON, `receipts` не массив или в нём больше 100 элементов. `GET /certificates/:uid/receipts`: `uid` не `bytes32` или неверный формат `epoch` |
| 401 | `unauthorized` | Cron: нет или неверный `CRON_SECRET` |
| 404 | `receipt_not_found` | Неизвестный или неверно записанный `receiptId`; эпохи нет или в ней нет квитанций сертификата |
| 413 | `payload_too_large` | Тело `POST /receipts` больше 128 КиБ (131 072 байта) |
| 503 | `receipts_unavailable` | Квитанции не настроены; сбой хранилища квитанций или в нём нет нужной записи; для cron Stats не заданы схемы Stats |

Cron-маршруты также возвращают общие `502 chain_unavailable` (RPC, EAS) и, для
Stats, `502 indexer_unavailable`.

### `POST /receipts` — акцептор

Полномочие даёт подпись каждой квитанции и allowlist акцепторов (`RECEIPT_ACCEPTORS`).

```json
{ "receipts": [ { "certificateUid": "0x…", "acceptor": "0x…", "kind": 1,
  "jobIdHash": "0x…", "requestHash": "0x…", "agentSigHash": "0x…",
  "receiptId": "0x…", "timestamp": 1796562000, "acceptorSig": "0x…" } ] }
```

`200`:

```json
{ "results": [ { "receiptId": "0x…", "status": "accepted" },
  { "receiptId": "0x…", "status": "invalid", "reason": "bad_signature" } ] }
```

- **[receipts-post]** Тело — до 100 [подписанных квитанций](acceptor-sdk.md#квитанция);
  пустой массив даёт пустой `results`. Результаты идут в порядке квитанций запроса.
  `status` — `accepted`, `duplicate` или `invalid`; `reason` есть только у `invalid`.
  Негодная квитанция не отклоняет остальные. `presented` и итоги одного предъявления
  внутри пакета обрабатываются в порядке массива, поэтому `presented` должна идти
  раньше итога. Лимита частоты запросов в сервисе нет.
- **[internal-outcome]** Акцептор из `RECEIPT_ACCEPTORS` может отправить подписанный
  итог внутренней задачи (`completed` или `failed`) с нулевым `agentSigHash`.
  Сервис проверяет всю действующую цепочку в Base и сверяет UID её аккредитации
  с парами `адрес акцептора:UID аккредитации` из `RECEIPT_INTERNAL_ACCREDITATIONS`.
  Для акцепторов без такой настройки действуют прежние пары
  `адрес акцептора:UID сертификата` из `RECEIPT_INTERNAL_BINDINGS`.
  Для такого итога `presented` не требуется, а её счётчик не увеличивается.
  Проверки подписи, возраста и `receiptId` действуют. Попытка отправить `presented`
  с нулевым `agentSigHash` для настроенного внутреннего пути даёт `malformed`.
  Чтения цепочки переиспользуются в пределах одного запроса.
- Проверки идут в порядке таблицы, возвращается первая причина:

| `reason` | Когда |
|---|---|
| `malformed` | Нарушен [`[receipt-json]`](acceptor-sdk.md#eip-712) или [`[receipt-id]`](acceptor-sdk.md#eip-712). `receiptId` в ответе — из запроса в нижнем регистре, а если он не `bytes32`, то нулевой |
| `bad_signature` | Подпись не восстанавливается в `acceptor` |
| `acceptor_not_allowed` | Акцептора нет в allowlist |
| `stale_timestamp` | `timestamp` старше времени сервиса более чем на 24 часа |
| `future_timestamp` | `timestamp` впереди времени сервиса более чем на 5 минут |
| `certificate_unavailable` | RPC недоступен или не ответил за отведённое время при проверке цепочки внутреннего итога. Повторите отправку той же квитанции |
| `outcome_without_presented` | Для итога требуется ранее принятая `presented` или цепочка внутреннего итога не подтверждает разрешённую аккредитацию |
| `outcome_mismatch` | `certificateUid`, `jobIdHash` или `agentSigHash` итога расходятся с `presented` |
| `conflicting_receipt` | Под этим `receiptId` уже принята другая `presented` |
| `conflicting_outcome` | Уже принят другой итог этого предъявления |

Точный повтор принятой квитанции (все поля и подпись) даёт `duplicate`; он проверяется
после подписи и allowlist и до окна времени и чтения цепочки. Проверка цепочки нужна
при приёме новой квитанции по настроенной аккредитации.

### `GET /certificates/:uid/receipts?epoch=` — публичный

Без `epoch`: `200 { "epochs": ["2026-12-06T13"] }` — ID опубликованных эпох с
квитанциями сертификата по возрастанию; для неизвестного UID список пуст.

`epoch` — [ID эпохи](acceptor-sdk.md#эпоха): `YYYY-MM-DDTHH`, возможно с суффиксом
`-` и 16 цифрами.

- **[receipts-by-epoch]** С `epoch` возвращает
  `200 { epochId, batchUid, root, dataUri, receipts }`; каждый элемент `receipts` —
  подписанная квитанция с добавленными `leaf` и `proof` (массив `bytes32`).

### `GET /receipts/:receiptId/proof` — публичный

- **[proof-query]** После публикации эпохи:
  `200 { "status": "published", epochId, batchUid, root, leaf, proof, dataUri }`.
  Принятая, но ещё не опубликованная квитанция: `200 { "status": "pending" }`.

### `GET /receipts/presentations` — публичный

- **[presentation-total]** `200 { "presented": 123 }` — накопительное число
  квитанций `presented` по всем сертификатам в подтверждённых пакетах `Receipt Batch`
  на Base. Сервис суммирует счётчики из сохранённых метаданных этих эпох.
  Квитанции в ожидании публикации и квитанции `completed` и `failed` в число
  не входят. Если подтверждённых пакетов ещё нет, ответ содержит `presented: 0`.
  Если сервис квитанций выключен или хранилище недоступно, ответ `503`.

### `GET /internal/receipts/epoch`, `GET /internal/receipts/stats` — cron

- **[receipts-cron]** Требуют `Authorization: Bearer <CRON_SECRET>`; в отличие от
  `/internal/manifest-publication/retry`, admin-токен не принимается. Без заданного
  `CRON_SECRET` отвечают `401`.

| Маршрут | `200`, опубликовано | `200`, публиковать нечего |
|---|---|---|
| `epoch` | `{ "published": true, epochId, batchUid, count }` | `{ "published": false }` |
| `stats` | `{ "published": true, upToEpoch, txHashes }` | `{ "published": false }` |

Действия — `STORY-0010/epoch-batch` и `STORY-0010/daily-stats`, повторы после
сбоя — [DOC-0016](acceptor-sdk.md#хранение-и-повторы-на-стороне-licensr), расписание —
[deployment](../deployment.md#квитанции-акцептора-в-story-0010).

## Входные данные

Два входа заполняют записи о агенте: карточку присылает сам агент, отчёт присылает эмитент по итогам
ассессмента. Принимаются только поля ниже. Лишнее поле, неверный тип или превышение лимита дают
`400` до любой транзакции. Сервис не отбрасывает лишнее молча, а отклоняет запрос: подписанные данные
остаются ровно такими, какими их подписали. Манифест агента описан в
[разделе `POST /agent-certificates`](#post-agent-certificates--эмитент) и тоже не принимает лишних полей.

### Карточка агента v1

Источник — агент, `POST /agent-cards`. Сервис записывает её в `tokenURI` ERC-8004 и добавляет только
служебные поля `type`, `active`, `supportedTrust`, `registrations` и сервис `Licensr`.
Проверка — `agentCardError` в [`src/erc8004.ts`](../../../../services/certification/src/erc8004.ts).

| Поле | Обязательно | Формат |
|---|---|---|
| `name` | да | Непустая строка, до 64 символов. Из неё строится ENS-метка агента |
| `description` | да | Непустая строка, до 1000 символов |
| `services` | да | 1–20 объектов `{ name, endpoint, version? }`; хотя бы один `name` из `MCP`, `A2A`, `web` |
| `services[].name` | да | Непустая строка, до 32 символов |
| `services[].endpoint` | да | URL `https://`, до 2048 символов |
| `services[].version` | нет | Непустая строка, до 32 символов |
| `image` | нет | URL `https://`, до 2048 символов |
| `x402Support` | нет | `boolean`, по умолчанию `false` |
| `tags` | нет | До 10 непустых строк, до 32 символов каждая |

### Отчёт ассессмента v1

Источник — ассессмент эмитента, поле `report` в `POST /agent-certificates`. В EAS попадает
`reportHash` всего отчёта и `results` из него. Проверка — `reportError` в
[`src/report.ts`](../../../../services/certification/src/report.ts).

| Поле | Обязательно | Формат |
|---|---|---|
| `assessmentId` | да | Строка до 256 символов; равна `assessmentId` Master Certificate |
| `assessmentVersion` | да | Строка до 256 символов; равна `assessmentVersion` Master Certificate |
| `agentId` | да | Строка до 256 символов; равна `agentId` запроса |
| `codeDigest` | да | `bytes32`; равен хешу манифеста запроса |
| `outcome` | да | `passed`, `failed` или `insufficient_evidence`; выпуск только при `passed` |
| `results` | да | `{ ключ критерия: число }` по `criteria` Master Certificate; поле `results` запроса должно совпадать |
| `spend` | нет | Объект доказательств модуля spend-guard; форма — [контракт модуля](spend-module.md) |
| `reassessmentId`, `previousCertificateUid`, `masterCertificateUid`, `assessmentHash`, `programHash` | нет | `bytes32`; добавляет стенд повторной аттестации |
| `evidence` | нет | Объект статусов доказательств; добавляет стенд повторной аттестации |

Отчёт повторной аттестации берётся целиком из сохранённого прогона и сверяется с ним
(`422 reassessment_report_invalid`).

## Расширение ENS

Контракт [STORY-0004](../../stories/story-0004-ens-names.md) реализован локально. `licensr.eth` зарегистрировано в Ethereum mainnet на кошелёк Licensr. Основной путь выдачи имён — выпуск сертификата (см. «ENS-имена при выпуске» выше); `POST /names` нужен для ручной выдачи и повтора. Проверка по имени использует Ethereum mainnet и принимает записи только под именем, которое принадлежит доверенному кошельку Licensr.

При попытке выбрать [зарезервированную метку агента](../../stories/story-0004-ens-names.md#зарезервированные-метки-агентов) `POST /names` и `PUT /agents/:tokenId/name` возвращают `409 name_reserved`. При автоматической выдаче сертификат выпускается с `201`, `ens.name` равен `null`, а `ens.error` сообщает `This ENS name is reserved`.

### `POST /names` — admin

```json
{ "certificateUid": "0x…", "label": "demo-agent", "issuerName": "demo-issuer.licensr.eth" }
```

`label` — одна свободная метка после нормализации ENS. `issuerName` явно передаёт администратор. Сервис читает обе сети, проверяет статус сертификата и сопоставляет опубликованное имя эмитента с адресом подписанта и UID аккредитации в EAS. Только затем публикует записи агента. Набор записей публикуется целиком. Одновременные запросы на одну метку дают не более одной выдачи. Успешный ответ `201` возвращает `{ name, issuerName, certificateUid, txHash }` после подтверждения транзакции.

Для сертификата с ID из Identity Registry ERC-8004 на Base набор записей включает `io.licensr.agentId` с каноническим `agentId` (сеть, реестр, токен). Сертификаты прежнего формата по-прежнему можно назвать, но у их имён нет этой записи.

Опциональное поле `endpoint` имеет форму `{ "protocol": "mcp" | "web", "url": "https://..." }`. Сервис записывает адрес в соответствующий ENSIP-26 text record. URL сохраняется как заявленный адрес и не вызывается сервисом.

Предлагаемые ошибки: `400 invalid_request` для неверной метки или имени эмитента вне пространства Licensr, `409 name_taken` для занятой метки, `422 certificate_invalid` для недействительного сертификата, `422 issuer_name_mismatch` при несовпадении имени эмитента с цепочкой. Неизвестный UID возвращает существующий `404 not_found`.

### `PUT /agents/:tokenId/name` — admin

```json
{ "name": "relay-2.licensr.eth", "previousName": "relay.licensr.eth" }
```

Заменяет ENS-имя агента с токеном ERC-8004 `:tokenId` ([STORY-0004](../../stories/story-0004-ens-names.md#замена-имени-агента-по-токену), черновик). Сервис нормализует оба имени и проверяет привязку старого к токену и его текущему владельцу по правилам Story. При отсутствии доказуемой привязки возвращает `422 previous_name_mismatch` до любой записи. Метод работает без чтения или записи в EAS.

Сервис публикует записи агента и канонический `io.licensr.agentId` на свободном новом имени, затем отвязывает старое имя. Ответ `200` содержит `{ name, previousName, txHash, unlinkTxHash, error }`. При успехе `error` равен `null`. Если отвязка не подтвердилась, `unlinkTxHash` равен `null`, а `error` содержит причину. Повтор запроса с уже совпадающими записями нового имени повторяет отвязку с `txHash: null`.

Ошибки: `401 unauthorized`, `400 invalid_request` (имя вне пространства, одинаковые имена, неверный `tokenId`), `404 not_found` (токен не зарегистрирован), `404 name_not_found` (у старого имени нет записей), `409 name_taken`, `422 previous_name_mismatch`, `502 chain_unavailable`, `503 ens_unavailable`.

### `GET /names/:name/verify?scope=` — публичный

Для нормализованного подимени Licensr возвращает ответ [проверки по UID](#get-certificatesuidverifyscope--публичный) с полями `name` и `issuerName`. Параметр `scope` применяется по тем же правилам. Несовпадение связей ENS и EAS возвращается как `200` со статусом `name_mismatch`. Если само имя не содержит UID сертификата, ответ — `404 name_not_found`. Некорректное имя или имя вне пространства Licensr — `400 invalid_request`.

Для обоих методов сбой чтения ENS или EAS возвращает `502 chain_unavailable`. При отключённом ENS соответствующий метод возвращает `503 ens_unavailable`. При неподтверждённой записи клиент может сначала проверить опубликованное имя тем же GET-запросом, затем при необходимости повторить выдачу.

### `GET /names/:name/issuer` — публичный профиль эмитента

Сверяет Base-адрес из ENS с получателем аккредитации `io.licensr.accreditation`
и проверяет аккредитацию в Base EAS. Возвращает `name`, `issuer`,
`accreditation` и `masterCertificates` с вложенными `certificates`. Индексатор
EAS перечисляет выпущенные записи по адресу эмитента, а сервис сверяет UID,
подписи, схемы и связи с доверенными аккредитациями в Base. Отозванные и
истёкшие сертификаты остаются в истории с актуальным статусом. Индексатор
может отставать от сети. Отсутствие привязки возвращает `404 issuer_name_not_found`,
несовпадение имени и доверенной аккредитации — `422 issuer_name_mismatch`.

Для каждого Master Certificate ответ включает `assessmentHash` и `criteria`.
Поле `programme` в списке эмитента и в `assessment` сертификата агента
содержит название, условия прохождения и правила оценки, если в каталоге
Licensr есть соответствующая методика. Сервис сверяет Keccak-256 канонического
JSON с `assessmentHash`, а также идентификатор, версию, область и критерии
с записью Master Certificate. В отсутствие совпадения интерфейс использует
только критерии из Base.

### Данные карточки `/verify`

Поиск по адресу использует `GET /holders/:address/certificates` и проверку по UID. Обе проверки возвращают `chain.agent.issuedAt` из EAS. При `include=transaction` сервис запрашивает `chain.agent.txHash` в индексаторе Base для того же UID. Если индексатор не вернул хеш, поле равно `null`, а карточка показывает ссылку на EAS Explorer по UID и результат проверки цепочки.

С `include=transaction` ответы `/certificates/:uid/verify` и `/names/:name/verify`
содержат также `workHistory`. В `/names/:name/issuer` поле есть всегда, в каждом
элементе `masterCertificates`. Stats публикуются в EAS Base mainnet; карточка
ссылается на `https://base.easscan.org/attestation/view/<statsUid>`.
`workHistory` принимает одну из форм:

| Значение | Когда |
|---|---|
| `{ "stats": { … } }` | Есть опубликованные Stats |
| `{ "stats": null }` | Записей Stats ещё нет либо квитанции в сервисе не настроены |
| `{ "unavailable": true }` | Не прочитано хранилище квитанций; остальные данные ответа возвращаются |

`stats` сертификата агента: `{ presented, completed, failed, byAcceptor, upToEpoch, statsUid }`,
где `byAcceptor` — `{ адрес в нижнем регистре: { presented, completed, failed } }`.
`stats` Master Certificate: `{ presented, completed, failed, issued, statsUid }`.
Счётчики — числа. Сервис берёт их из своего хранилища, куда записывает после
подтверждения `multiAttest`; EAS при этом запросе для Stats не читается. Карточка
показывает при `stats: null` нули, при `unavailable` — сообщение о временной недоступности.

## Основания и ограничения
Контракт выведен из STORY-0001 и STORY-0002; изменения STORY-0002 (манифест, согласие держателя, список по ключу)
проверены локальными тестами без сети, в сети (Base mainnet) не проверены. Поле `codeDigest` в запросе выпуска убрано без периода совместимости. Совместимость не гарантируется до `v1`.
Предъявление с подписанным HTTP-запросом сюда не входит ([FEAT-0004](../../product/features/feat-0004-certificate-consumption.md)).

Состояние выпуска STORY-0006 и evidence Base mainnet фиксируются в
[Story](../../stories/story-0006-erc8004-agent-card.md#проверка).

## Публикация манифеста

Выпуск [STORY-0005](../../stories/story-0005-manifest-publication.md) описан
в [REL-0001](../../releases/rel-0001-manifest-publication.md).

- `GET /master-certificates/:uid/manifest-profile` возвращает `assessmentId`,
  `assessmentVersion`, `profile` и команду `generator`.
  `PUT` на тот же путь принимает `{ profile, signature }`. Эмитент подписывает
  EIP-712 `ManifestProfile { bytes32 masterCertificateUid, bytes32 profileDigest }`
  в домене `{ name: "Licensr manifest profile", version: "1", chainId: 8453 }`.
  `profileDigest` равен keccak256 канонического JSON профиля. Повтор той же записи
  идемпотентен, смена сохранённого профиля возвращает `409 manifest_profile_locked`.
  В отсутствие профиля действует v0, который фиксируется при первом подготовленном
  выпуске для этого Master Certificate.
- Профиль содержит `version`, `allowModelFree` и `configSchema` для публичного объекта
  `config`. При `allowModelFree: true` обе величины `model` и `systemPromptHash`
  могут быть `null` для клиента без модели. `POST /master-certificates/:uid/manifest-profile/validate`
  принимает `{ manifest }` и возвращает `{ profileVersion, codeDigest }` или
  `400 manifest_invalid`. Проверка при выпуске использует тот же профиль.
- Подпись держателя для выпуска и публикации использует домен `Licensr` версии `1`.
  В структуре `HolderConsent` между `issuer` и `deadline` добавлено поле
  `bool publishManifest` со значением `true`. Подписи прежнего домена нужно получить заново.
- `POST /agent-certificates` сохраняет закрытую копию и подписанную транзакцию до её отправки.
  Пока подтверждение ожидается, ответ `202 { issuanceStatus: "pending", txHash }`.
  Повторяют тот же подписанный запрос. После подтверждения ответ `201` содержит UID,
  `txHash`, `reportHash`, `codeDigest` и `manifestPublication` со значением `published`
  или `pending`. Во втором случае сервис возобновляет публикацию для того же UID.
  При окончательном отказе EAS ответ содержит `502 issuance_failed`.
- `GET /manifests/:codeDigest` возвращает `200` с каноническим JSON уже
  опубликованной версии. Неверный `bytes32` даёт `400 invalid_request`,
  отсутствие публичной копии — `404 manifest_not_found`.
- Если временную копию не удалось сохранить перед выпуском или публичное
  хранилище недоступно либо содержит копию с другим хешем, API возвращает
  `502 manifest_store_unavailable`. Сбой Blob после подтверждения выпуска
  отражается как `pending` в успешном ответе с UID.
- `/verify` возвращает `agent.manifest` и `agent.manifestMatches`. Результат сверки
  равен `true` для совпавшей копии. При несовпадении возвращаются
  `manifest: null` и `manifestMatches: false`, при отсутствии копии или сбое
  чтения оба поля равны `null`. Статус цепочки определяется EAS.
