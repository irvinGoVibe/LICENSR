---
schema_version: 2
id: "STORY-0010"
project: "licensr"
kind: "story"
title: "Квитанции акцептора: проверяемые счётчики предъявлений и итогов работы"
status: "approved"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-06"
verified_at: null
sources: ["internal/wiki/architecture/contracts/acceptor-sdk.md", "internal/wiki/architecture/contracts/presentation-signatures.md", "internal/wiki/architecture/contracts/eas-schemas.md", "internal/wiki/architecture/contracts/certification-api.md", "internal/wiki/product/features/feat-0006-post-issuance-monitoring.md", "internal/wiki/product/features/feat-0004-certificate-consumption.md", "https://eips.ethereum.org/EIPS/eip-712", "https://eips.ethereum.org/EIPS/eip-8021", "https://docs.attest.org/docs/developer-tools/eas-sdk"]
approved_by: "IrvinJang"
approval_ref: "chat:2026-12-06 (Claude Code, /story-draft — «записывай, сразу апрувд»)"
feature_ids: ["FEAT-0006", "FEAT-0004"]
primary_feature: "FEAT-0006"
feature_exemption: null
delivery_status: "in_progress"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0008", "STORY-0004", "DOC-0015", "DOC-0008", "DOC-0006", "DOC-0005"]
---

# Квитанции акцептора: проверяемые счётчики предъявлений и итогов работы

## Цель и основание

Публично показать, сколько раз агенты предъявили Agent Certificate и сколько
задач завершено успешно или неуспешно. Любой проверяющий может убедиться, что
счётчики не завышены. Расход газа Licensr — не больше $2 в сутки при ~200 000
предъявлений в сутки на Base.

Основание — решение в чате с пользователем (06.12.2026). Оно заменяет отдельные
on-chain записи по каждой задаче из
[DOC-0015](../../architecture/contracts/acceptor-sdk.md): одна запись на
задачу в Base при целевом объёме не укладывается в бюджет газа.

## Сейчас → требуется

**Сейчас.** В карточке `/verify` блок Work history показывает заглушку
«On-chain work history is not available yet.» (`services/certification/src/verify-page.ts`).
Черновик DOC-0015 предлагает акцептору публиковать на каждую задачу записи
EAS `Access Granted` и `Work Outcome` (`[grant-record]`, `[outcome-record]`,
`[idempotent-publication]`, `[history-index]`). Плательщик газа не выбран
(`[gas-payer]`). Licensr отправляет транзакции по одной, без `multiAttest`
и без builder code. Cron один, суточный. Базы данных нет.

**Требуется.**
1. Акцептор подписывает квитанцию EIP-712 об одном событии.
2. Licensr принимает квитанции пакетами.
3. Раз в час Licensr публикует корень Меркла квитанций одной записью EAS
   `Receipt Batch`, а полный файл эпохи кладёт в публичное хранилище.
4. Раз в сутки одной транзакцией `multiAttest` Licensr записывает накопительные
   `Certificate Stats` и `Issuer Stats`.
5. Карточка `/verify` показывает счётчики и путь независимой проверки.
6. Газ оплачивает Licensr; это закрывает `DOC-0015/[gas-payer]`.

## Scope

**In scope**
- Тип `Receipt` и его подпись в SDK акцептора.
- `POST /receipts` с идемпотентностью по `receiptId`.
- Почасовая публикация эпохи: файл и `Receipt Batch`.
- Суточная публикация `Certificate Stats` и `Issuer Stats`.
- Три новые схемы EAS и их регистрация в Base Sepolia и Base mainnet.
- `GET /certificates/:uid/receipts`, `GET /receipts/:receiptId/proof`.
- Блок Work history в карточках Agent и Master Certificate в `/verify`.
- Builder code ERC-8021 во всех транзакциях Licensr.
- Замер газа на Base Sepolia.

**Out of scope**
- Проверка подписанного запроса в SDK и сигнал эмитенту — остаются в
  [STORY-0008](../story-0008-acceptor-sdk/index.md).
- Отдельные этапы «сдача результата» и «допуск без предъявления».
- Публикация полной подписи агента и `signature base` в файле эпохи.
- Контрольные проверки, оплата, интеграции с API-шлюзами.
- Защита от сговора акцептора и агента сверх allowlist и разбивки по акцепторам.
- Управление allowlist: кто утверждает адреса, остаётся в `DOC-0015/[trusted-acceptors]`.
  В MVP allowlist — список адресов в конфигурации Licensr.

## Модель данных

### Квитанция (EIP-712 `Receipt`)

| Поле | Тип | Значение |
|---|---|---|
| `certificateUid` | `bytes32` | UID предъявленного Agent Certificate |
| `acceptor` | `address` | Адрес акцептора из allowlist |
| `kind` | `uint8` | `1 presented`, `2 completed`, `3 failed` |
| `jobIdHash` | `bytes32` | Хеш идентификатора задачи, как в DOC-0015 |
| `requestHash` | `bytes32` | Хеш подписанного предъявления агента ([DOC-0008](../../architecture/contracts/presentation-signatures.md)), включая `nonce` |
| `agentSigHash` | `bytes32` | Хеш подписи агента из предъявления |
| `receiptId` | `bytes32` | `keccak256(chainId, acceptor, requestHash, slot)`, где `slot` — `presented` либо `outcome`. Ключ дедупликации |
| `timestamp` | `uint64` | Время события по часам акцептора, Unix |

`acceptorSig` — подпись EIP-712 акцептора; входит в файл эпохи вместе с квитанцией.
`requestHash` и `agentSigHash` связывают квитанцию с уже подписанным предъявлением
агента; дополнительного запроса к агенту нет. Полная подпись агента в файл эпохи
не публикуется.

### Схемы EAS (attester — Licensr)

| Схема | `recipient` | `refUID` | Данные | Частота |
|---|---|---|---|---|
| `Receipt Batch` | `0x0` | нет | `bytes32 root, uint64 epochStart, uint64 epochEnd, uint32 count, bytes32 dataHash, string dataUri` | Раз в эпоху, если в эпохе есть квитанции |
| `Certificate Stats` | `0x0` | UID Agent Certificate | `uint64 presented, uint64 completed, uint64 failed, uint64 upToEpoch` | Раз в сутки, только для изменившихся сертификатов |
| `Issuer Stats` | `0x0` | UID Master Certificate | `uint64 issued, uint64 presented, uint64 completed, uint64 failed` | Раз в сутки, только для изменившихся эмитентов |

Счётчики накопительные: текущее значение — последняя запись по `refUID`.

## Правила

- **[receipt-signing]** SDK подписывает квитанцию `presented` после фактического
  допуска агента. После финального решения по задаче SDK подписывает
  `completed` или `failed` с тем же `jobIdHash` и `requestHash`.
  У одного предъявления не больше одного итога.
- **[receipt-intake]** SDK держит квитанции в очереди и отправляет
  `POST /receipts` пакетами до 100 штук с повторами. По каждой квитанции
  Licensr отвечает `accepted`, `duplicate` или `invalid` с причиной.
  `invalid` получает квитанция, если:
  - подпись акцептора неверна;
  - акцептора нет в allowlist;
  - `timestamp` старше 24 часов или в будущем;
  - итог пришёл без принятой `presented` по тому же `requestHash`;
  - пришёл второй итог с другим `kind`.
  Повтор той же квитанции возвращает `duplicate` и не меняет счётчики.
- **[epoch-batch]** По расписанию (настройка, по умолчанию раз в час) Licensr
  выполняет шаги:
  1. Собирает непубликованные квитанции.
  2. Сортирует листья по `(certificateUid, receiptId)` и строит дерево Меркла.
  3. Публикует файл `epoch-<ISO-час>.jsonl.gz`: все квитанции с подписями в
     порядке листьев, в публичном хранилище, по постоянному URL.
  4. Создаёт одну запись `Receipt Batch`.
  Если квитанций нет, транзакция не отправляется. Квитанция, пришедшая поздно,
  попадает в следующую эпоху с исходным `timestamp`.
  Формат листа, хеш пар и `dataHash` фиксируются в DOC-0015 тестовым вектором.
- **[receipt-proof]** После публикации эпохи у принятой квитанции есть
  `epochId`, UID `Receipt Batch` и доказательство Меркла.
- **[daily-stats]** Раз в сутки Licensr одной транзакцией `multiAttest` публикует:
  - `Certificate Stats` для Agent Certificates, по которым с прошлой публикации
    добавились квитанции;
  - `Issuer Stats` для их Master Certificates. `issued` — число выпущенных
    Agent Certificates, включая отозванные; остальные поля — суммы по Agent
    Certificates этого эмитента. Прошлые факты при отзыве не пересчитываются.
- **[builder-code]** Каждая транзакция Licensr несёт суффикс ERC-8021 с builder
  code Licensr: публикация эпохи и Stats, выпуск сертификатов, ERC-8004, ENS.
  base.dev учитывает транзакции (~25 в сутки), а не квитанции.
- **[trust-limits]** Licensr не может завысить счётчик: каждая квитанция требует
  подписи акцептора из allowlist. Licensr не может незаметно выбросить квитанцию:
  акцептор получает доказательство включения и может его проверить. Публично
  проверяемо заявление акцептора, а не участие агента: акцептор в одиночку или в
  сговоре с агентом может создать лишние квитанции. Риск снижают allowlist и
  разбивка счётчиков по акцепторам. Эти ограничения указаны в публичном описании
  проверки.

## API

| Метод | Путь | Ответ |
|---|---|---|
| `POST` | `/receipts` | Статус по каждой квитанции: `accepted` / `duplicate` / `invalid` |
| `GET` | `/certificates/:uid/receipts?epoch=` | Квитанции сертификата в эпохе с подписями и доказательствами Меркла, UID `Receipt Batch` |
| `GET` | `/receipts/:receiptId/proof` | `epochId`, UID `Receipt Batch`, `root`, доказательство; до публикации — `pending` |
| `GET` | `/internal/receipts/epoch`, `/internal/receipts/stats` | Внутренние cron-маршруты, `Bearer CRON_SECRET`, как существующий `/internal/...` |

## Сценарии

1. Агент предъявляет сертификат подписанным запросом. Сервис допускает его,
   SDK подписывает `presented` и ставит квитанцию в очередь.
2. Сервис принимает результат или отказывает. SDK подписывает `completed` или
   `failed` по той же задаче.
3. SDK отправляет пакет и получает статусы. При сетевой ошибке пакет отправляется
   повторно, ранее принятые квитанции возвращаются как `duplicate`.
4. В конце эпохи Licensr публикует файл и `Receipt Batch`. Акцептор запрашивает
   доказательство и сверяет его с корнем в EAS.
5. Раз в сутки появляются `Certificate Stats` и `Issuer Stats`. Карточка `/verify`
   показывает новые значения.
6. Проверяющий независимо:
   - скачивает файлы эпох по `dataUri` всех `Receipt Batch` и сверяет `dataHash`;
   - проверяет подписи акцепторов;
   - пересобирает корни и сравнивает их с EAS;
   - пересчитывает счётчики до `upToEpoch` и сравнивает их со Stats.

**Карточка Agent Certificate.** Счётчики `Presented`, `Completed`, `Failed`, `upToEpoch`.
Есть ссылка на последнюю запись `Certificate Stats` в EAS Scan, разбивка по
адресам акцепторов и ссылка «Как проверить» с путём из сценария 6.
**Карточка Master Certificate.** `Issued` и суммарные `Presented`, `Completed`,
`Failed` со ссылкой на последнюю запись `Issuer Stats`.
**Состояния блока.** Значения; `0`, если записей Stats нет; недоступность, если
не прочитан EAS или хранилище — данные сертификата при этом показываются отдельно.

## Критерии приёмки

- [ ] **[ac-receipt-signed]** Дано, что сервис допустил агента по действительному
  предъявлению, а затем принял результат. Когда SDK обрабатывает оба события,
  тогда создаются две квитанции `presented` и `completed` с одинаковыми
  `jobIdHash` и `requestHash` и разными `receiptId`. Подпись EIP-712 каждой
  проверяется адресом акцептора. Проверяет `STORY-0010/receipt-signing`.
- [ ] **[ac-idempotent-retry]** Дано, что SDK отправил пакет из 100 квитанций,
  а ответ потерян. Когда SDK повторяет тот же пакет, тогда все 100 получают
  `duplicate`. В эпоху попадает по одному листу на квитанцию, счётчики не растут.
  Проверяет `STORY-0010/receipt-intake`.
- [ ] **[ac-invalid-receipts]** Дано, что в пакете есть квитанции, каждая с одной проблемой:
  - чужая подпись;
  - акцептор вне allowlist;
  - `timestamp` старше 24 часов;
  - итог без `presented`;
  - второй итог с другим `kind`.
  Когда Licensr обрабатывает пакет, тогда каждая из них получает `invalid` с
  причиной, остальные — `accepted`. Проверяет `STORY-0010/receipt-intake`.
- [ ] **[ac-epoch-published]** Дано, что за эпоху принято N > 0 квитанций.
  Когда отрабатывает cron эпохи, тогда:
  - по постоянному URL доступен файл из N квитанций в порядке листьев;
  - в EAS Scan на Base Sepolia видна одна запись `Receipt Batch`;
  - в ней `count = N`, а `dataHash` совпадает с хешем файла;
  - если квитанций нет, транзакция не отправлена.
  Проверяет `STORY-0010/epoch-batch`.
- [ ] **[ac-late-receipt]** Дано, что квитанция с `timestamp` 23 часа назад пришла
  после закрытия своей эпохи. Когда отрабатывает следующий cron, тогда она входит
  в новую эпоху с исходным `timestamp`. Проверяет `STORY-0010/epoch-batch`.
- [ ] **[ac-proof-verifies]** Дано, что эпоха опубликована. Когда акцептор вызывает
  `GET /receipts/:receiptId/proof`, тогда доказательство вместе с листом квитанции
  даёт `root` из записи `Receipt Batch` в EAS. Изменённая квитанция проверку не
  проходит. Проверяет `STORY-0010/receipt-proof`.
- [ ] **[ac-daily-stats]** Дано, что за сутки изменились счётчики K сертификатов
  одного эмитента. Когда отрабатывает суточный cron, тогда одна транзакция
  `multiAttest` создаёт K записей `Certificate Stats` и одну `Issuer Stats`.
  Значения равны предыдущим плюс прирост за сутки. Сертификаты без изменений
  новых записей не получают. Проверяет `STORY-0010/daily-stats`.
- [ ] **[ac-independent-recount]** Дано, что на Base Sepolia опубликованы минимум
  две эпохи и одна суточная Stats. Когда скрипт проверки выполняет сценарий 6
  только по публичным данным (EAS и `dataUri`), тогда:
  - все подписи акцепторов верны;
  - корни совпадают;
  - пересчитанные счётчики равны значениям Stats.
  Проверяет `STORY-0010/trust-limits`.
- [ ] **[ac-verify-card]** Дано, что для Agent Certificate опубликована `Certificate Stats`.
  Когда пользователь открывает `/verify`, тогда видит:
  - счётчики и разбивку по акцепторам;
  - ссылку на точную запись в EAS Scan и путь проверки;
  - в карточке Master — `Issued` и суммы.
  При недоступном EAS или хранилище блок сообщает о недоступности, данные
  сертификата остаются. Проверяет `FEAT-0006/ac-work-history-unavailable`.
- [ ] **[ac-gas-budget]** Дано, что на Base Sepolia измерен `gasUsed` для
  `Receipt Batch` и для `multiAttest` при нескольких значениях K. Когда расчёт
  делается для 24 эпох и одной суточной транзакции при 200 000 квитанций в сутки,
  с зафиксированной ценой газа и курсом ETH на Base mainnet, тогда суточная
  стоимость ≤ $2. Замеры, допущение о K и расчёт сохранены как evidence.
  Если `multiAttest` не помещается в один блок, результат замера фиксирует разбиение.
- [ ] **[ac-builder-code]** Дано, что builder code зарегистрирован. Когда Licensr
  отправляет транзакции `Receipt Batch`, `multiAttest`, выпуска, ERC-8004 и ENS,
  тогда calldata каждой оканчивается суффиксом ERC-8021, разбор которого даёт
  builder code Licensr. После выпуска на mainnet транзакции видны в атрибуции
  base.dev. Проверяет `STORY-0010/builder-code`.

## Техническое влияние

- **`eas.ts`.**
  - Добавить `multiAttest`.
  - Добавить data suffix ERC-8021 ко всем отправкам Licensr. Поддержку suffix
    в `eas-sdk` нужно проверить; запасной путь — сборка calldata вручную.
  - `erc8004.ts`, `ens.ts`, `scripts/ens-publish.ts` тоже отправляют транзакции
    и получают suffix.
- **`config.ts`.**
  - Добавить в `SchemaUids` `receiptBatch`, `certificateStats`, `issuerStats`.
  - Добавить настройки: интервал эпохи (по умолчанию 1 ч), allowlist акцепторов,
    builder code.
- **`api.ts`.**
  - Новые публичные маршруты.
  - Два cron-маршрута по существующему шаблону `/internal/...` + `CRON_SECRET`.
  - В `vercel.json` добавить почасовой и суточный cron.
- **Хранение без БД (Vercel Blob).**
  - Квитанции в ожидании — объекты create-once по `receiptId`; запись create-once
    даёт идемпотентность.
  - Индекс `receiptId → epochId/proof`, файлы эпох (public), состояние счётчиков.
- **SDK акцептора.** Подпись EIP-712 и очередь. Хранение очереди — на стороне
  сервиса акцептора, как в `DOC-0015/[idempotent-publication]`.
- **`verify-page.ts`.** Заменить заглушку Work history.
- **Тесты.** `test/fake-chain.ts` расширяется под `multiAttest` и проверку suffix.
  Нужны тестовые векторы EIP-712, листа и корня.
- **Совместимость.** Существующие схемы и сертификаты не меняются. Схемы
  `Access Granted`/`Work Outcome` не регистрировались, миграции нет.

## Влияние на документацию

| Документ | Изменение | Правила |
|---|---|---|
| [DOC-0015](../../architecture/contracts/acceptor-sdk.md) | Раздел «Замены требований»; новые правила квитанций, эпох, Stats; закрыть `[gas-payer]`: платит Licensr | `[grant-record]`, `[outcome-record]` → `[receipt-signing]`; `[idempotent-publication]` → `[receipt-intake]`; `[history-index]` → `[epoch-batch]`, `[receipt-proof]`, `[daily-stats]`. `[pilot-gate]`, `[issuer-signal]` без изменений |
| [DOC-0006](../../architecture/contracts/eas-schemas.md) | Три новые схемы, регистрация в сетях, история схем | Новые правила схем |
| [DOC-0005](../../architecture/contracts/certification-api.md) | `POST /receipts`, `GET /certificates/:uid/receipts`, `GET /receipts/:receiptId/proof` | Новые правила API |
| [FEAT-0006](../../product/features/feat-0006-post-issuance-monitoring.md) | Таблица истории: Presented / Completed / Failed вместо Presented / Jobs granted / Work submitted / Work accepted; квитанции и Stats вместо записей по задаче; раздел «Замены требований» | `[work-records]`, `[pilot-work-history]`, `[ac-work-stage-counts]` → новые ID |
| [FEAT-0004](../../product/features/feat-0004-certificate-consumption.md) | Сверить пилотный SDK на упоминания публикации записей; обязанность подписывать квитанции | По итогам сверки |
| [technical-context.md](../../architecture/technical-context.md) | Абзац «История работы» | — |
| [STORY-0008](../story-0008-acceptor-sdk/index.md) | Сузить: оставить проверку SDK и сигнал эмитенту; убрать `ac-check-and-grant` (публикацию), `ac-linked-outcome`, `ac-explorers-and-certificate`, `ac-unconfirmed-and-untrusted` либо перенаправить на эту Story | — |

## План Linear

Linear не подключён. Предложение (не согласовано, задачи не создаются):

1. Контракт квитанций и эпох (DOC-0015, DOC-0006, DOC-0005, FEAT-0006,
   technical-context, STORY-0008).
2. SDK: подпись `Receipt`, очередь, пакетная отправка.
3. `POST /receipts`, хранение, allowlist.
4. Почасовой cron эпохи и proof API.
5. Суточный `multiAttest` Stats и builder code во всех транзакциях.
6. Work history в `/verify`, скрипт независимой проверки, замер газа на Sepolia.

## Проверка

| AC | Результат | Evidence |
|---|---|---|
| STORY-0010/ac-receipt-signed | pass | `test/receipts.test.ts` › «signs presented and completed with the same request and different IDs (ac-receipt-signed)»: одинаковые `jobIdHash` и `requestHash`, разные `receiptId`, `verifyReceiptSignature` даёт true по адресу акцептора и false при другом chainId, другом ключе или изменённом поле. Вектор EIP-712/лист/корень сверен с DOC-0015 («matches the independently generated EIP-712, leaf, root and gzip vectors») |
| STORY-0010/ac-idempotent-retry | pass | `test/receipts-api.test.ts` › «deduplicates a 100-item SDK batch… (ac-idempotent-retry)»: ответ на первый пакет из 100 потерян, повтор через SDK даёт 100× `duplicate`. Эпоха `count: 100`, файл = порядок листьев, Stats 50/50/0. Повтор через 25 ч снова даёт `duplicate`, новых эпохи и Stats нет |
| STORY-0010/ac-invalid-receipts | pass | `test/receipts-api.test.ts` › «returns ordered machine reasons… (ac-invalid-receipts)»: `bad_signature`, `acceptor_not_allowed`, `stale_timestamp`, `outcome_without_presented`, `conflicting_outcome`; дополнительно `future_timestamp`, `outcome_mismatch`, `conflicting_receipt`, `malformed`; остальные получают `accepted`. Код: `src/receipt-service.ts:165-182` |
| STORY-0010/ac-epoch-published | pass локально; Sepolia — not_run | Локально: `test/receipts-api.test.ts` › «publishes ordered signed receipts, one Batch, and no empty transaction (ac-epoch-published)» — одна `Receipt Batch`, `count=3`, `dataHash = keccak256(file)`, файл в порядке листьев, пустая эпоха без транзакции (`txCount` = 1). Не проверены постоянный публичный URL в живом Blob и запись в EAS Scan Base Sepolia |
| STORY-0010/ac-late-receipt | pass | `test/receipts-api.test.ts` › «keeps a late receipt timestamp in the next epoch (ac-late-receipt)»: квитанция с `timestamp` −23 ч попадает в следующую эпоху с исходным `timestamp` |
| STORY-0010/ac-proof-verifies | pass локально; против EAS Sepolia — not_run | `test/receipts-api.test.ts` › «returns pending, a proof tied to Batch… (ac-proof-verifies)»: до публикации `pending`. После публикации `verifyMerkleProof(leaf, proof, root)` = true, `root` равен корню из записи Batch (FakeChain). Квитанция с `timestamp+1` даёт false |
| STORY-0010/ac-daily-stats | pass локально; Sepolia — not_run | `test/receipts-api.test.ts` › «publishes changed certificate and issuer totals in one tx per day (ac-daily-stats)»: один `multiAttest`, `[[certificateStats,2],[issuerStats,1]]`, txCount +1. Значения равны прошлым плюс приросту, разбивка `byAcceptor` верна. Неизменённый и отозванный сертификаты новых записей не получают; `issued=3` с учётом отозванного. `test/chain.test.ts` › «multiAttest: one transaction, K + 1 attestations» |
| STORY-0010/ac-independent-recount | not_run (логика скрипта — pass) | Нужны ≥2 эпохи и одна Stats на Base Sepolia и прогон `npm run verify-receipts`. Логика проверена: `test/receipt-recount.test.ts` › «verifies two epochs, latest Stats and the issuer sum…» (`status: pass, uniqueEpochs: 2`) и негативные случаи (tampered, hash, signature, root, stats, duplicate, stale Stats, чужой attester) |
| STORY-0010/ac-verify-card | not_run (API и рендер — pass) | Нужна визуальная проверка `/verify` в браузере на развёрнутом сервисе с опубликованной Stats. Из кода: `test/verify-page-work.test.ts` — состояния values/empty/error/disabled в API Agent и Master, данные сертификата сохраняются. Ссылки на `base`/`base-sepolia.easscan.org/attestation/view/<statsUid>`, нулевое состояние 3/4 строки. Рендер: `src/verify-page.ts` `renderWorkHistory` |
| STORY-0010/ac-gas-budget | not_run | Нужен прогон `npm run gas-receipts` на Base Sepolia (ключ с ETH, не ключ Licensr-attester) с `--gas-price-gwei`, `--eth-usd`, `--out` и сохранение JSON как evidence. Расчёт проверен: `test/receipt-recount.test.ts` › «projects 24 hourly batches and rounded-up chunks of 200 Stats rows», «builds the Batch and one multiAttest per size…» |
| STORY-0010/ac-builder-code | not_run (суффикс — pass) | Блокировано открытым вопросом `[builder-code]`: код не зарегистрирован, а атрибуцию base.dev можно проверить только после выпуска на mainnet. Локально суффикс проверен: `test/chain.test.ts` › «[spec:STORY-0010/builder-code] …» — тестовый вектор ERC-8021, attest/multiAttest/revoke/delegated, ERC-8004 register/certify, ENS multicall (ровно один раз), register-schemas |

QA-приёмка локальной части: pass, коммит `593af92`, 06.12.2026 (typecheck, `npm test` 198 passed / 1 skipped, `register-schemas --dry-run`, `docs_check` ok). Сетевые прогоны не выполнялись.

## Выпуск и откат

1. Base Sepolia: регистрация схем, замер газа, сквозной прогон.
2. Base mainnet: отдельно, после регистрации builder code и фиксации UID схем.

**Откат.** Отключить cron в `vercel.json` и приём `POST /receipts`. Опубликованные
записи EAS и файлы эпох остаются и проверяются по сохранённым ссылкам. Release
IDs — после проверки.

## Риски

- **Почасовой cron.** Не проверено, что тариф Vercel проекта разрешает
  почасовые cron-задачи.
- **Хранение.** ~200 000 квитанций в сутки (~400 000 объектов с индексом) в
  Blob без БД. Лимиты операций, листинг и стоимость не измерены; может
  понадобиться БД.
- **Газ `multiAttest`.** Зависит от числа K изменившихся сертификатов за сутки.
  K при целевом объёме неизвестно, газ не измерен; возможен выход за лимит блока.
- **Builder code.** Код не зарегистрирован.
- **Suffix.** Поддержка calldata suffix в `eas-sdk` и API `ox/erc8021`
  (`Attribution.toDataSuffix`) не проверены.
- **Накрутка акцептором.** Участие агента публично не проверяется; акцептор
  может создать лишние квитанции. Мера — `[trust-limits]`.

## Открытые вопросы

Not decided: [builder-code] Значение builder code Licensr и кто его регистрирует.
Зависит: `ac-builder-code`, выпуск на mainnet.

## Definition of Done
- [ ] Критерии проверены, evidence сохранено.
- [ ] Требуемая документация обновлена.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения

Пока только этот `index.md`. Связанные документы:
[STORY-0008](../story-0008-acceptor-sdk/index.md) ·
[DOC-0015](../../architecture/contracts/acceptor-sdk.md) ·
[DOC-0008](../../architecture/contracts/presentation-signatures.md) ·
[DOC-0006](../../architecture/contracts/eas-schemas.md) ·
[DOC-0005](../../architecture/contracts/certification-api.md).
Дизайн-итерации, PR, коммиты и QA-прогоны появятся по мере работы.
