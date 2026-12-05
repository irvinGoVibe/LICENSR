---
schema_version: 2
id: "STORY-0002"
project: "licensr"
kind: "story"
title: "Привязка агента к сертификату: манифест, владение ключом, поиск по ключу"
status: "approved"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: "2026-12-05"
sources: ["internal/wiki/decisions/dec-0001-agent-manifest-and-black-box-assessment.md", "internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/stories/story-0001-certification-module.md"]
approved_by: "IrvinJang"
approval_ref: "internal/wiki/stories/story-0002-agent-binding.md"
feature_ids: ["FEAT-0003"]
primary_feature: "FEAT-0003"
feature_exemption: null
delivery_status: "done"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0001", "STORY-0005", "REL-0001", "DEC-0001", "DOC-0005", "DOC-0006", "DOC-0008"]
---

# Привязка агента к сертификату: манифест, владение ключом, поиск по ключу

## Цель и основание
[STORY-0001](story-0001-certification-module.md) сделала цепочку выдачи, отзыва и проверки.
Но агент в сертификате описан тремя полями, которые эмитент вписывает сам, и сервис
ни одно из них не проверяет:

| Поле | Что сейчас | Чем плохо |
|---|---|---|
| `agentId` | Произвольная строка | Терпимо для MVP: реестр агентов не нужен (вне scope) |
| `codeDigest` | Хеш присылает эмитент | Формата манифеста нет, хеш никто не может пересчитать |
| `presentationKey` (`recipient`) | Любой адрес | Сертификат можно выпустить на чужой ключ |

Требования — `FEAT-0003/subject-binding` и `FEAT-0003/material-change`,
модель агента — [DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md).

## Сейчас → требуется
- **Манифест.** Сейчас: `codeDigest` — непроверяемый `bytes32`. Требуется: описан минимальный
  манифест и единая каноническая форма; сервис сам считает `codeDigest` из манифеста.
- **Владение ключом.** Сейчас: эмитент указывает любой `presentationKey`. Требуется: держатель
  ключа подписывает согласие на выпуск; без верной подписи сертификат не выдаётся.
- **Поиск.** Сейчас: список сертификатов по ключу есть только на демо-стенде под admin-токеном.
  Требуется: публичный метод «сертификаты этого ключа».

## Scope

**In:**
- Формат манифеста v0 и функция `manifestDigest` в SDK (`keccak256` канонического JSON).
- `POST /agent-certificates`: поле `manifest` вместо `codeDigest`; поле `holderSignature` (EIP-712 согласие держателя ключа).
- `GET /holders/:address/certificates` — публичный список Agent Certificate по ключу предъявления (индексатор EAS).
- Скрипт эмитента, сквозной тест и демо-стенд: подпись согласия держателем, манифест.
- Обновление контракта API, глоссария, FEAT-0003, DEC-0001.

**Out:**
- Реестр агентов, владельцы, связь версий одного агента, поиск по `agentId`.
- Хранение манифеста в Licensr: манифест публикует владелец агента; сервис его не хранит (БД нет).
- Проверка, что агент реально работает с заявленным манифестом (TEE, надзор) — [FEAT-0006](../product/features/feat-0006-post-issuance-monitoring.md).
- Подписанные HTTP-запросы при предъявлении (DOC-0008) — отдельная Story.
- Ротация ключа предъявления, смарт-аккаунты (ERC-1271).
- Изменение схем EAS: поля сертификата не меняются.

## Решения для MVP
Самый простой вариант; пересматривается после MVP.

| Тема | Решение |
|---|---|
| Манифест v0 | JSON: `model {provider, snapshot}`, `systemPromptHash`, `tools [{name, version}]`, `knowledge [{name, hash}]`, `orchestrationHash`, `config {}`, `permissions [string]`. Поля из DEC-0001; `knowledge`, `config`, `permissions` можно оставить пустыми |
| Валидация манифеста | Только форма: обязательные поля есть, хеши — `bytes32`, `snapshot` непустой. Алиас модели от snapshot сервис не отличает |
| Версия агента | `codeDigest = keccak256(canonicalJson(manifest))`, хеши `bytes32` в манифесте предварительно приводятся к нижнему регистру — тот же `canonicalJson`, что для отчёта и критериев |
| Согласие держателя | EIP-712, домен `Licensr` v0, chainId 8453; тип `HolderConsent {bytes32 masterCertificateUid, string agentId, bytes32 codeDigest, address issuer, uint64 deadline}`. Адрес подписи должен быть равен `presentationKey` |
| Где хранится согласие | Нигде: сервис проверяет подпись при выпуске и не пишет её в EAS |
| Поиск по ключу | Индексатор EAS GraphQL Base, как на стенде; при недоступности — `502 indexer_unavailable` |
| Совместимость | Контракт API `v0` — черновик; старое поле `codeDigest` в запросе убирается без периода совместимости |

## Сценарии
1. Владелец агента составляет манифест и считает `codeDigest` утилитой SDK.
2. Держатель ключа предъявления подписывает `HolderConsent` на конкретный Master Certificate, агента и версию.
3. Эмитент отправляет `POST /agent-certificates` с манифестом, отчётом, оценками, своей подписью и согласием держателя.
4. Сервис считает `codeDigest` из манифеста, сверяет его с отчётом, проверяет согласие и выпускает сертификат с `recipient` = ключ держателя.
5. Акцептор или держатель запрашивает `GET /holders/:address/certificates` и получает UID сертификатов; каждый проверяет по `/verify`.

Ошибки (новые коды):
- `400 manifest_invalid` — манифест не проходит проверку формы;
- `422 report_mismatch` — `codeDigest` из манифеста не равен `codeDigest` отчёта (существующий код);
- `403 holder_consent_invalid` — нет согласия, оно просрочено, подписано не `presentationKey` или на другие данные.

## Критерии приёмки
- [ ] **[ac-digest-from-manifest]** Дано, что эмитент прислал манифест. Когда сертификат выпущен, его `codeDigest` равен `keccak256` канонического JSON манифеста, а тот же манифест с другим порядком ключей даёт тот же хеш. Проверяет `FEAT-0003/subject-binding`.
- [ ] **[ac-manifest-changed]** Дано, что отчёт аттестации выпущен на манифест M. Когда эмитент присылает манифест M' с другой моделью, сервис отвечает `422 report_mismatch`. Проверяет `FEAT-0003/material-change`.
- [ ] **[ac-manifest-invalid]** Дано, что в манифесте нет `model.snapshot` или хеш не `bytes32`. Когда эмитент запрашивает выпуск, ответ — `400 manifest_invalid`, транзакция не отправляется.
- [ ] **[ac-holder-consent]** Дано, что держатель ключа K подписал согласие. Когда эмитент выпускает сертификат, `recipient` равен K. Проверяет `FEAT-0003/ac-key-from-assessment` (в MVP ключ подтверждается подписью согласия, не стендом).
- [ ] **[ac-foreign-key]** Дано, что согласие подписано ключом L, а в запросе `presentationKey` = K, или согласие выдано на другой Master Certificate, агента, версию или эмитента. Когда эмитент запрашивает выпуск, ответ — `403 holder_consent_invalid`.
- [ ] **[ac-consent-expired]** Дано, что `deadline` согласия прошёл. Когда эмитент запрашивает выпуск, ответ — `403 holder_consent_invalid`.
- [ ] **[ac-holder-lookup]** Дано, что на ключ K выпущены сертификаты. Когда запрашивают `GET /holders/K/certificates`, ответ содержит их UID; для ключа без сертификатов — пустой список.

## Техническое влияние
- `services/certification/src`: `manifest.ts` (форма и `manifestDigest`), `requests.ts`, `api.ts`, `sdk.ts` (экспорт `manifestDigest`, подпись согласия), `issuer.ts`.
- Перенос запроса к индексатору из `stand.ts` в публичный метод.
- Демо-стенд: шаг «держатель подписывает согласие» ключом `STAND_HOLDER_KEY`, поле манифеста вместо `codeDigest`.
- Схемы EAS и сетевые параметры не меняются; ранее выпущенные сертификаты остаются действительными.

## Влияние на документацию
- [Контракт API](../architecture/contracts/certification-api.md): поля `manifest`, `holderSignature`, новый метод и коды ошибок.
- [Схемы EAS](../architecture/contracts/eas-schemas.md): `codeDigest` считается сервисом из манифеста.
- [Глоссарий](../product/glossary.md): «Манифест агента» — ссылка на формат v0, «Согласие держателя».
- [FEAT-0003](../product/features/feat-0003-certificate-lifecycle.md): `subject-binding` — ключ подтверждается согласием держателя.
- [DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md): ссылка на формат манифеста v0 в разделе «Реализация».
- [development](../architecture/development.md), README сервиса: пример манифеста и подписи согласия.

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
Unit-тесты (`vitest`, фейковая сеть) на каждый AC; сквозной `npm run e2e` на Base mainnet
для `ac-digest-from-manifest`, `ac-holder-consent`, `ac-foreign-key`, `ac-holder-lookup`.

- **Локально:** `npm test` (vitest, EAS и индексатор заменены фейками в памяти, без сети), 05.12.2026, ветка `feat/story-0002-agent-binding` — 39 тестов pass (9 новых для STORY-0002, плюс проверка регистра хешей в `ac-digest-from-manifest`); `npm run typecheck` — без ошибок.
- **Base mainnet:** `npm run e2e` дополнен проверками STORY-0002. Запуск 05.12.2026 заблокирован: на ключе Licensr ~0,0002 ETH, первая транзакция не отправилась, прогон остановлен без записей в сети. Нужно пополнить ключ и повторить.
- **Base mainnet, повторно:** код STORY-0002 в `main` (PR #21) выпущен вместе с [REL-0001](../releases/rel-0001-manifest-publication.md) (STORY-0005), где Agent Certificate прошёл путь выпуска STORY-0002: манифест и согласие держателя. Проверка живого сервиса 05.12.2026: [`/verify`](https://licensr-certification.vercel.app/certificates/0x9d41acf31e14b9e026613542b7fadec04c69351ed8e2581290dcef7f2aa58d92/verify) вернул `status: valid`, `codeDigest` = хеш манифеста, `presentationKey` = ключ держателя `0xF52F…AaEc`; [`/holders/0xF52F…AaEc/certificates`](https://licensr-certification.vercel.app/holders/0xF52FD9F4E9a3A0b92220Bf85766A44403a83AaEc/certificates) вернул три UID, новые первыми; ключ без сертификатов — пустой список; неверный адрес — `400`. `ac-foreign-key` отклоняет запрос до отправки транзакции, поэтому проверяется локально.

| AC | Локально | Base mainnet | Evidence |
|---|---|---|---|
| STORY-0002/ac-digest-from-manifest | pass | pass | `test/api.test.ts` `[spec:STORY-0002/ac-digest-from-manifest]`: `/verify` возвращает `codeDigest` = `manifestDigest(manifest)`; другой порядок ключей и хеши в верхнем регистре дают тот же хеш |
| STORY-0002/ac-manifest-changed | pass | — | Манифест с другой моделью при отчёте на исходный → `422 report_mismatch`, транзакций нет |
| STORY-0002/ac-manifest-invalid | pass | — | Нет `model.snapshot`, пустой snapshot, хеш не `bytes32`, `tools` без версии, нет манифеста → `400 manifest_invalid`, транзакций нет |
| STORY-0002/ac-holder-consent | pass | pass | Согласие держателя K → `recipient` записи и `presentationKey` в `/verify` = K |
| STORY-0002/ac-foreign-key | pass | — (до транзакции) | Подпись ключом L, другой Master Certificate, агент, версия, эмитент, нет согласия → `403 holder_consent_invalid`, транзакций нет |
| STORY-0002/ac-consent-expired | pass | — | `holderDeadline` < текущего времени → `403 holder_consent_invalid` |
| STORY-0002/ac-holder-lookup | pass | pass | Индексатор подменён фейком: два UID ключа K (новые первыми), пустой список для ключа без сертификатов; запрос к EAS GraphQL — по схеме агента и checksummed `recipient`; неверный адрес → 400, индексатор недоступен → `502 indexer_unavailable` |

## Выпуск и откат
Деплой сервиса в Vercel по [deployment](../architecture/deployment.md). Данных и миграций нет.
Откат — предыдущий деплой Vercel; выпущенные сертификаты от отката не зависят.

## Открытые вопросы
Поля манифеста v0 из таблицы решений утвердил IrvinJang 05.12.2026.

Неблокирующие:

Not decided: [manifest-publication] Где владелец публикует манифест, чтобы акцептор мог сверить хеш? В MVP — на усмотрение владельца.

## Definition of Done
- [ ] Критерии проверены, evidence сохранено.
- [ ] Требуемая документация обновлена.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Реализация — `services/certification/`; PR и QA-прогоны добавляются ссылками.
