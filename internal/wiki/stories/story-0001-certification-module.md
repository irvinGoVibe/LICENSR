---
schema_version: 2
id: "STORY-0001"
project: "licensr"
kind: "story"
title: "MVP модуля сертификации: аккредитация, выпуск, отзыв и проверка в EAS"
status: "approved"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: "2026-12-05"
sources: ["internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/architecture/technical-context.md", "internal/wiki/product/first-release-modules.md", "internal/wiki/product/glossary.md"]
approved_by: "IrvinJang"
approval_ref: "https://github.com/irvinGoVibe/LICENSR/pull/9"
feature_ids: ["FEAT-0003"]
primary_feature: "FEAT-0003"
feature_exemption: null
delivery_status: "done"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["DOC-0002", "DOC-0003", "DOC-0004", "DOC-0005", "DOC-0006", "DOC-0007"]
---

# MVP модуля сертификации: аккредитация, выпуск, отзыв и проверка в EAS

## Цель и основание
Первая версия Licensr начинается с [модуля сертификации](../product/first-release-modules.md).
Нужен работающий HTTP API, через который Licensr аккредитует эмитента, эмитент
выпускает Master Certificate и сертификаты агентов, отзывает их, а любой может
проверить сертификат по UID. Требования — [FEAT-0003](../product/features/feat-0003-certificate-lifecycle.md),
устройство записей и объём MVP — [технический контекст](../architecture/technical-context.md).

## Сейчас → требуется
Сейчас продуктового кода нет. Требуется сервис, реализующий цепочку
**Issuer Accreditation → Master Certificate → Agent Certificate** в EAS
по правилам объёма MVP: только стандартный EAS, делегированная подпись эмитента,
проверка всей цепочки при чтении.

## Scope

**In:**
- Регистрация трёх схем EAS скриптом.
- HTTP API: аккредитация, отзыв аккредитации, Master Certificate, Agent Certificate,
  отзыв сертификатов, проверка по UID.
- Проверка, что сертификат агента выпускается только из отчёта с исходом `passed`.
- Скрипт эмитента для подписи выпуска и отзыва (EIP-712), чтобы пройти сценарий без UI.
- Сквозной тест в сети по критериям ниже.

**Out:**
- Модуль аттестации и стенд: отчёт подаётся как тестовый JSON.
- Предъявление с подписанным HTTP-запросом, `nonce`, записи `Access Granted` и `Work Completed`
  ([FEAT-0004](../product/features/feat-0004-certificate-consumption.md)).
- UI, база данных, хранение отчётов, оплата, ENS, ERC-8004, продление, ротация ключей,
  собственные контракты и resolver.

## Решения для MVP
Приняты в этой Story как самый простой вариант; пересматриваются после MVP.

| Тема | Решение |
|---|---|
| Стек | TypeScript, Node.js, `@ethereum-attestation-service/eas-sdk` |
| Сеть | Base mainnet, стандартный контракт EAS. Сначала была Base Sepolia, перенесено 05.12.2026 ([deployment](../architecture/deployment.md#среды)) |
| Форма | HTTP API сервис Licensr (Hono) |
| Хостинг | Vercel Functions |
| Хранилище | Нет: источник истины — EAS |
| Ключи | Сервис хранит только ключ Licensr (env). Ключ эмитента у эмитента; сервис получает его подпись |
| Доступ | Аккредитация и её отзыв — по статическому admin-токену (env). Остальные записи защищены подписью эмитента |
| Область | Строка; совпадение области — точное равенство строк |
| `recipient` Agent Certificate | Адрес ключа предъявления сертификанта |
| Хеш отчёта | `keccak256` канонического JSON отчёта |

Схемы EAS и параметры сети — [eas-schemas](../architecture/contracts/eas-schemas.md).
Контракт API — [certification-api](../architecture/contracts/certification-api.md).
Хостинг, env и ключи — [deployment](../architecture/deployment.md).

## Сценарии

1. Licensr аккредитует эмитента на методологию и область → UID аккредитации.
2. Эмитент подписывает Master Certificate на версию аттестации со ссылкой на аккредитацию → UID.
3. Эмитент подписывает Agent Certificate по отчёту `passed` со ссылкой на Master Certificate → UID.
4. Кто угодно проверяет UID и получает `valid` со сведениями.
5. Эмитент отзывает сертификат или Licensr отзывает аккредитацию → проверка возвращает `revoked`.

Правила проверки цепочки:
- звенья найдены, схемы ожидаемые, `refUID` ведут к аккредитации;
- аккредитацию подписал доверенный адрес Licensr из конфигурации;
- `attester` Master Certificate и Agent Certificate равен `recipient` аккредитации;
- ни одно звено не отозвано и не истекло;
- область Master Certificate равна области аккредитации; если передан `scope`, он равен им же.

Ошибки: неверная подпись эмитента, подпись не того адреса, несуществующий `refUID`,
отчёт без `passed` — отказ с понятной причиной, транзакция не отправляется.

## Критерии приёмки
- [x] **[ac-full-chain-valid]** Дано, что Licensr аккредитовал эмитента, а эмитент выпустил Master Certificate. Когда эмитент выпускает сертификат агента по отчёту `passed` и его проверяют по UID, ответ — `valid` с эмитентом, агентом, версией аттестации и областью. Проверяет `FEAT-0003/ac-linked-parent-certificate`, `FEAT-0003/ac-independent-verification`.
- [x] **[ac-not-passed]** Дано, что отчёт имеет исход `failed` или `insufficient_evidence`. Когда эмитент запрашивает выпуск, сервис отказывает и транзакцию не отправляет. Проверяет `FEAT-0003/ac-unsupported-issuance`.
- [x] **[ac-no-accreditation]** Дано, что адрес не аккредитован или аккредитация отозвана. Когда он подписывает Master Certificate, сервис отказывает. Проверяет `FEAT-0003/ac-issuer-without-accreditation`.
- [x] **[ac-revoked-agent]** Дано, что эмитент отозвал сертификат агента. Когда его проверяют, ответ — `revoked`. Проверяет `FEAT-0003/ac-revoked-status`.
- [x] **[ac-revoked-chain]** Дано, что отозвана аккредитация или Master Certificate. Когда проверяют ранее выданный сертификат агента, ответ — `revoked` с указанием звена. Проверяет `FEAT-0003/ac-revoked-parent`.
- [x] **[ac-expired]** Дано, что истёк срок любого звена. Когда проверяют сертификат, ответ — `expired` с указанием звена. Проверяет `FEAT-0003/expiry-and-revocation`.
- [x] **[ac-wrong-scope]** Дано, что сертификат выдан в области A. Когда его проверяют с `scope=B`, ответ — `out_of_scope`. Проверяет `FEAT-0003/verifiable-claims`.
- [x] **[ac-foreign-signer]** Дано, что Agent Certificate подписан не тем адресом, который аккредитован. Когда его проверяют, ответ — `invalid_chain`. Проверяет `FEAT-0003/issuer-accreditation`.

Ограничение MVP: исход отчёта сервис принимает от эмитента как есть — проверяется
только поле `outcome`, подлинность отчёта не проверяется до появления модуля аттестации.

## Предусловия
Выполнены 05.12.2026:
- ключ Licensr создан и пополнен ETH на Base mainnet;
- ключ эмитента в сквозном тесте создаётся случайно — ETH ему не нужен, газ платит Licensr;
- заполнить `.env` по [deployment](../architecture/deployment.md#переменные-окружения).

Проект Vercel для сквозного теста не нужен: тест идёт против локального сервиса.

## План реализации
1. Каркас `services/certification/`: `package.json`, TypeScript, Hono, vitest, `.env` loader.
2. `src/config.ts` — чтение env; `src/eas.ts` — клиент EAS, кодирование данных схем.
3. `scripts/register-schemas.ts` — регистрация трёх схем, вывод UID для env и [eas-schemas](../architecture/contracts/eas-schemas.md).
4. `src/verify.ts` — проверка цепочки как чистая функция от трёх прочитанных записей.
5. `src/routes/*` — 6 методов по [контракту API](../architecture/contracts/certification-api.md).
6. `scripts/issuer.ts` — подпись Master Certificate, Agent Certificate и отзыва ключом эмитента и вызов API.
7. `scripts/e2e.ts` — сквозной сценарий в сети, печатает UID и статусы.
8. Обновить [development](../architecture/development.md) командами, внести UID схем и адрес Licensr.

## План проверки
Unit-тесты (`vitest`) покрывают `verify.ts` и проверки запросов без сети.
Сквозной тест `scripts/e2e.ts` идёт против локального сервиса и Base mainnet.

| AC | Unit | Сквозной тест |
|---|---|---|
| ac-full-chain-valid | да | Полная цепочка → `valid` |
| ac-not-passed | да | `failed` → `422 report_not_passed`, UID не создан |
| ac-no-accreditation | да | Неаккредитованный ключ → `403 issuer_not_accredited`; отозванная аккредитация → `422 parent_invalid` |
| ac-revoked-agent | да | Отзыв через `/revocations` → `revoked`, `failedLink: agent` |
| ac-revoked-chain | да | Отзыв аккредитации → `revoked`, `failedLink: accreditation` |
| ac-expired | да | Звено с `expiresAt` = сейчас + 60 с, ожидание → `expired` |
| ac-wrong-scope | да | `?scope=` другой области → `out_of_scope` |
| ac-foreign-signer | да | Ключ Licensr пишет Agent Certificate напрямую в EAS со ссылкой на Master → `invalid_chain` |

## Техническое влияние
- Новый каталог приложения `services/certification/` (TypeScript), конфигурация через env
  по [deployment](../architecture/deployment.md#переменные-окружения).
- Внешняя зависимость: контракт EAS на Base mainnet и RPC-провайдер.
- Ключ Licensr нужен с ETH на Base mainnet для газа.
- Секреты только в env, не в репозитории.

## Влияние на документацию
- [development](../architecture/development.md): стек, команды установки, запуска и тестов — сделано.
- [Технический контекст](../architecture/technical-context.md): выбранные стек, сеть и форма для модуля — сделано.
- Контракты [API](../architecture/contracts/certification-api.md) и [схем EAS](../architecture/contracts/eas-schemas.md), [deployment](../architecture/deployment.md) — созданы и сверены с кодом; UID схем и адрес Licensr внесены после регистрации в Base mainnet — сделано.
- FEAT-0003: `availability` и `lifecycle` не меняются: записи Release нет, сервис работает как демонстрация MVP.

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
Реализация: `services/certification/`, коммит `62ec073` (ветка `docs/agent-model-and-presentation`, код как в `main` после PR #13).
Среды и даты прогонов:
- **Локально:** `npm test` (vitest, EAS заменён фейком в памяти, без сети), 05.12.2026 — 30 тестов pass.
- **Base mainnet:** `npm run e2e` против локального сервиса и реального EAS, 05.12.2026 ~22:11 UTC — 8 из 8 pass.
  Схемы — текущие, с полями `criteria` и `results` ([eas-schemas](../architecture/contracts/eas-schemas.md#сети)).

| AC | Локально | Base mainnet | Evidence |
|---|---|---|---|
| STORY-0001/ac-full-chain-valid | pass | pass | Agent Certificate `0x6e7a69bd…5f600fd5` → `valid` с эмитентом, агентом, версией аттестации и областью |
| STORY-0001/ac-not-passed | pass | pass | Отчёт `failed` → `422 report_not_passed`, UID не создан |
| STORY-0001/ac-no-accreditation | pass | pass | Чужой ключ → `403 issuer_not_accredited`; отозванная аккредитация `0xaa19924e…b445314b8` → `422 parent_invalid` |
| STORY-0001/ac-revoked-agent | pass | pass | Отзыв через `/revocations` → `revoked`, `failedLink: agent` |
| STORY-0001/ac-revoked-chain | pass | pass | Отзыв аккредитации → `revoked`, `failedLink: accreditation` |
| STORY-0001/ac-expired | pass | pass | Звено с `expiresAt` = сейчас + 60 с → `expired`, `failedLink: accreditation` |
| STORY-0001/ac-wrong-scope | pass | pass | `?scope=` другой области → `out_of_scope` |
| STORY-0001/ac-foreign-signer | pass | pass | Agent Certificate от ключа Licensr `0xe7ab01cc…f639d14b6b` → `invalid_chain` |

UID и транзакции видны в [EAS Explorer Base](https://base.easscan.org) по адресу Licensr `0x05C15EA07dEf6a37C327A5a0C66CaE62FC376Cc0`.

Дефект, найденный при проверке: первый запуск `npm run e2e` в тот же день упал на втором шаге.
Аккредитация `0x2cf0b22c…5f546af908c47b` записалась (транзакция успешна), но чтение сразу после записи
вернуло `404 not_found`: узел публичного RPC отстал, несмотря на 3 подтверждения. Повторный запуск прошёл.
Риск для пользователей: эмитент, который выпускает Master Certificate сразу после аккредитации, может
получить ложный `404`. Не исправлено; простейшее исправление — повтор чтения при `null` после свежей записи
или свой RPC-провайдер вместо публичного.

## Выпуск и откат
Сеть — Base mainnet, записи постоянные; тестовые записи отзываются в конце сквозного теста. Сервис разворачивается в Vercel по [deployment](../architecture/deployment.md).
Откат: записи EAS неизменяемы; тестовые записи отзываются, схемы регистрируются заново при смене полей.

## Открытые вопросы
Неблокирующие:

Not decided: [report-format] Какой формат отчёта аттестации заменит тестовый JSON, когда появится модуль аттестации?

## Definition of Done
- [x] Критерии проверены в Base mainnet, evidence (UID записей, вывод тестов) сохранено.
- [x] Требуемая документация обновлена.
- [x] Результат принят: IrvinJang поручил закрыть Story в сессии 05.12.2026.
  Выпуск отдельно: сервис развёрнут как демонстрация MVP (staging), записи Release нет,
  поэтому `availability` FEAT-0003 не меняется.

## Пакет изменения
Реализация — [`services/certification/`](../../../services/certification/README.md): PR #9 (MVP), #11 (Vercel, mainnet), #13 (критерии и оценки).
QA-прогоны добавляются ссылками.
