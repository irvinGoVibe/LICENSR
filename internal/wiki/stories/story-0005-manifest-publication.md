---
schema_version: 2
id: "STORY-0005"
project: "licensr"
kind: "story"
title: "Публикация манифеста агента: публичная копия в Licensr, хеш в блокчейне"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/stories/story-0002-agent-binding.md", "internal/wiki/decisions/dec-0001-agent-manifest-and-black-box-assessment.md", "internal/wiki/architecture/contracts/certification-api.md", "internal/wiki/architecture/deployment.md"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003"]
primary_feature: "FEAT-0003"
feature_exemption: null
delivery_status: "backlog"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0002", "DEC-0001", "DOC-0005", "DOC-0006"]
---

# Публикация манифеста агента: публичная копия в Licensr, хеш в блокчейне

## Цель и основание
[STORY-0002](story-0002-agent-binding.md) сделала `codeDigest` хешем манифеста, но сам манифест
никуда не публикуется: в STORY-0002 остался открытый вопрос
`[manifest-publication]`. Акцептор видит в сертификате хеш, но не может узнать, из чего
состоит агент, и пересчитать хеш.

Решение IrvinJang (сессия Claude Code 2026-12-05; письменного источника в репозитории нет):
- оригинал манифеста — у владельца агента;
- публичная копия — у Licensr, в Vercel Blob;
- в блокчейне — только хеш (`codeDigest`); схема EAS не меняется.

Story закрывает `STORY-0002 [manifest-publication]`. Требование — `FEAT-0003/subject-binding`,
модель агента — [DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md).

## Сейчас → требуется
- **Хранение.** Сейчас: сервис манифест не хранит, состояния нет. Требуется: при выпуске сервис
  сохраняет нормализованный манифест в Vercel Blob под ключом `codeDigest`.
- **Чтение.** Сейчас: манифест по хешу получить негде. Требуется: публичный `GET /manifests/:codeDigest`.
- **Проверка.** Сейчас: `/verify` возвращает только `codeDigest`. Требуется: `/verify` возвращает
  манифест и признак совпадения его хеша с `codeDigest` сертификата.

## Scope

**In:**
- Хранилище манифестов (`manifestStore`): Vercel Blob в сервисе, фейк в памяти в тестах.
- `POST /agent-certificates`: запись манифеста перед отправкой транзакции.
- `GET /manifests/:codeDigest` — публичный метод.
- `GET /certificates/:uid/verify`: поля `agent.manifest` и `agent.manifestMatches`.
- Демо-стенд и `npm run e2e` — через общий путь выпуска.
- Обновление контракта API, развёртывания, глоссария, FEAT-0003, DEC-0001, STORY-0002.

**Out:**
- Хранение манифеста в блокчейне, изменение схем EAS.
- IPFS и другие децентрализованные хранилища — пересмотр после MVP.
- Удаление манифеста по запросу владельца.
- Проверка, что агент реально работает по манифесту, — [FEAT-0006](../product/features/feat-0006-post-issuance-monitoring.md).
- Приватные манифесты и ограничение доступа на чтение.
- Публикация манифестов ранее выпущенных сертификатов.

## Решения для MVP
Самый простой вариант; пересматривается после MVP.

| Тема | Решение |
|---|---|
| Хранилище | Vercel Blob, путь `manifests/<codeDigest>.json` (`codeDigest` в нижнем регистре), чтение публичное. Env `BLOB_READ_WRITE_TOKEN` |
| Что хранится | Нормализованный манифест (тот же `normalize`, что в `manifestDigest`: хеши `bytes32` в нижнем регистре) в каноническом JSON. `keccak256` сохранённого файла = `codeDigest` |
| Порядок записи | После всех проверок запроса, включая подпись эмитента, и до отправки транзакции. Сбой Blob → `502 manifest_store_unavailable`, транзакция не отправляется. Если после записи откажет EAS, лишняя копия безвредна: адресация по хешу |
| Повторный выпуск | Та же версия агента — перезапись тем же содержимым, идемпотентно |
| Сверка в `/verify` | Сервис читает копию по `codeDigest` сертификата и пересчитывает `manifestDigest`. `agent.manifestMatches`: `true` — совпал, `false` — не совпал, `null` — копии нет. `false` не меняет `status`, только флаг |
| Blob недоступен при `/verify` | `/verify` не падает: `manifest: null`, `manifestMatches: null`, `status` по EAS |
| Публичный метод | `GET /manifests/:codeDigest` → JSON манифеста; нет копии — `404 manifest_not_found`; не `bytes32` — `400 invalid_request`; Blob недоступен — `502 manifest_store_unavailable` |
| Согласие на публикацию | Манифест в запросе выпуска = согласие владельца на его публикацию. Отдельной подписи нет; правило прописывается в контракте API. Секретные части (промпт, код оркестрации, знания) в манифесте уже представлены хешами |
| Старые сертификаты | Манифест не восстанавливается: `manifest: null`, `manifestMatches: null` |
| Тесты | `manifestStore` в `AppDeps` подменяется фейком в памяти, как `holderIndexer`; без сети |
| Окружения | preview и production пишут в общий Base mainnet — Blob store один на оба |

## Сценарии
1. Эмитент отправляет `POST /agent-certificates` с манифестом (как в STORY-0002).
2. Сервис проверяет запрос и подпись эмитента, сохраняет нормализованный манифест в
   `manifests/<codeDigest>.json` и отправляет транзакцию.
3. Акцептор вызывает `/verify` и получает сертификат, манифест и `manifestMatches: true`.
4. Любой, зная `codeDigest`, получает манифест через `GET /manifests/:codeDigest` и сам
   пересчитывает хеш.
5. Демо-стенд выпускает сертификат через тот же `POST /agent-certificates`; манифест сохраняется так же.

Ошибки (новые коды):
- `502 manifest_store_unavailable` — Blob не ответил при выпуске или при `GET /manifests`;
- `404 manifest_not_found` — копии под этим `codeDigest` нет.

## Критерии приёмки
- [ ] **[ac-manifest-stored]** Дано, что сертификат выпущен с манифестом M. Когда запрашивают `GET /manifests/<codeDigest>`, ответ — нормализованный M, и `manifestDigest(ответ)` = `codeDigest` сертификата. Проверяет `FEAT-0003/subject-binding`.
- [ ] **[ac-verify-returns-manifest]** Дано, что сертификат выпущен после этой Story. Когда запрашивают `/verify`, ответ содержит `agent.manifest` = сохранённый манифест и `agent.manifestMatches: true`.
- [ ] **[ac-verify-mismatch]** Дано, что в хранилище под `codeDigest` сертификата лежит манифест с другим хешем. Когда запрашивают `/verify`, `agent.manifestMatches: false`, а `status` тот же, что без хранилища.
- [ ] **[ac-verify-no-manifest]** Дано, что копии манифеста нет (сертификат выпущен до этой Story). Когда запрашивают `/verify`, `agent.manifest: null`, `agent.manifestMatches: null`, `status` не меняется.
- [ ] **[ac-store-unavailable]** Дано, что Blob недоступен. Когда эмитент запрашивает выпуск, ответ — `502 manifest_store_unavailable`, транзакция не отправляется.
- [ ] **[ac-manifest-not-found]** Дано, что под хешем ничего не сохранено. Когда запрашивают `GET /manifests/<хеш>`, ответ — `404 manifest_not_found`; для значения не `bytes32` — `400 invalid_request`.
- [ ] **[ac-case-normalized]** Дано, что в манифесте хеши в верхнем регистре. Когда сертификат выпущен, сохранённый манифест содержит хеши в нижнем регистре, а `/verify` даёт `manifestMatches: true`.

## Техническое влияние
- `services/certification/src/manifest-store.ts` — новый: интерфейс `ManifestStore` (`put`, `get`) и реализация на Vercel Blob; ошибки хранилища — отдельный класс для `502`.
- `src/manifest.ts`: экспорт нормализации и канонической формы (`normalizeManifest`, текст для хранения); комментарий «The service does not store manifests» убрать.
- `src/api.ts`: `AppDeps.manifestStore`; выпуск — запись после проверки подписи эмитента, до `attestByDelegation` (разделить `delegatedAttest` на проверку и отправку); `/verify` — поля `manifest`, `manifestMatches`; маршрут `GET /manifests/:codeDigest`; обработка ошибки хранилища в `onError`.
- `src/config.ts`, `.env.example`: `BLOB_READ_WRITE_TOKEN`.
- `package.json`: `@vercel/blob`. API (перезапись без случайного суффикса, чтение) сверить с документацией перед реализацией.
- `test/api.test.ts`: фейк хранилища в памяти, тесты на каждый AC; `test/stand.test.ts` — фейк в `createApp`.
- `src/stand.ts`: своей логики записи нет — стенд отправляет выпуск в общий API; проверить тестом.
- `scripts/e2e.ts`: проверки `ac-manifest-stored`, `ac-verify-returns-manifest`.
- Схемы EAS и сетевые параметры не меняются; ранее выпущенные сертификаты остаются действительными. Контракт API `v0` — черновик; новые поля `/verify` добавляются без поломки.

## Влияние на документацию
- [Контракт API](../architecture/contracts/certification-api.md): метод `GET /manifests/:codeDigest`, поля `agent.manifest`/`agent.manifestMatches` в `/verify`, коды `manifest_store_unavailable` и `manifest_not_found`, правило «манифест в запросе = согласие на публикацию»; заменить «Манифест сервис не хранит». Заодно исправить расхождение в строке 108: «регистр hex не нормализуется» — в коде хеши `bytes32` приводятся к нижнему регистру.
- [Схемы EAS](../architecture/contracts/eas-schemas.md): `codeDigest` — где взять манифест (`GET /manifests/:codeDigest`).
- [Развёртывание](../architecture/deployment.md): «Состояние: нет» → Vercel Blob для манифестов; `BLOB_READ_WRITE_TOKEN` в таблице env; Blob store в проекте Vercel, один на preview и production.
- [development](../architecture/development.md): env и локальная работа с хранилищем.
- [Глоссарий](../product/glossary.md): «Манифест агента» — где публикуется.
- [FEAT-0003](../product/features/feat-0003-certificate-lifecycle.md): `subject-binding` — манифест версии доступен публично по `codeDigest`.
- [DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md), раздел «Реализация»: сервис хранит публичную копию манифеста.
- [STORY-0002](story-0002-agent-binding.md): `[manifest-publication]` закрыт ссылкой на STORY-0005; пункт Out «сервис его не хранит» — пометка. STORY-0002 `approved`, поэтому правка — draft diff на одобрение.
- [README сервиса](../../../services/certification/README.md): «No database», новый модуль `manifest-store.ts`, env.

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
Unit-тесты (`vitest`, EAS, индексатор и хранилище заменены фейками в памяти, без сети) на каждый AC;
сквозной `npm run e2e` на Base mainnet для `ac-manifest-stored` и `ac-verify-returns-manifest`.
Прогон в сети зависит от пополнения ключа Licensr (как в STORY-0002).

| AC | Локально | Base mainnet | Evidence |
|---|---|---|---|
| STORY-0005/ac-manifest-stored | not_run | not_run | Проверка ещё не выполнена |
| STORY-0005/ac-verify-returns-manifest | not_run | not_run | Проверка ещё не выполнена |
| STORY-0005/ac-verify-mismatch | not_run | — | Проверка ещё не выполнена |
| STORY-0005/ac-verify-no-manifest | not_run | — | Проверка ещё не выполнена |
| STORY-0005/ac-store-unavailable | not_run | — | Проверка ещё не выполнена |
| STORY-0005/ac-manifest-not-found | not_run | — | Проверка ещё не выполнена |
| STORY-0005/ac-case-normalized | not_run | — | Проверка ещё не выполнена |

## Выпуск и откат
Деплой сервиса в Vercel по [deployment](../architecture/deployment.md). Перед деплоем: создать
Blob store в проекте Vercel и прописать `BLOB_READ_WRITE_TOKEN` в Production и Preview.
Миграций нет; старые сертификаты получают `manifest: null`.
Откат — предыдущий деплой Vercel; копии в Blob остаются и ему не мешают, выпущенные сертификаты
от отката не зависят.

## Открытые вопросы
Решение «оригинал у владельца, публичная копия в Licensr (Vercel Blob), в блокчейне только хеш»
принял IrvinJang в сессии Claude Code 2026-12-05.

Неблокирующие:

Not decided: [ipfs-after-mvp] Переносить ли публичные копии в IPFS или другое контентно-адресуемое хранилище после MVP? В MVP — Vercel Blob.

## Definition of Done
- [ ] Критерии проверены, evidence сохранено.
- [ ] Требуемая документация обновлена.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Реализация — `services/certification/`; PR и QA-прогоны добавляются ссылками.
