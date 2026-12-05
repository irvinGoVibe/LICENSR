---
schema_version: 2
id: "DOC-0015"
project: "licensr"
kind: "reference"
title: "Контракт SDK акцептора, квитанций и сигнала эмитенту"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: null
sources: ["internal/wiki/stories/story-0010-acceptor-receipts/index.md", "services/certification/src/receipts.ts", "services/certification/src/acceptor-receipts.ts", "services/certification/test/receipts.test.ts", "services/certification/src/receipt-service.ts", "services/certification/src/receipt-store.ts", "services/certification/src/receipt-recount.ts", "internal/wiki/architecture/contracts/presentation-signatures.md", "internal/wiki/product/features/feat-0006-post-issuance-monitoring.md", "https://eips.ethereum.org/EIPS/eip-712", "https://docs.attest.org/docs/developer-tools/eas-sdk"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0004", "FEAT-0006"]
related_ids: ["STORY-0008", "STORY-0010", "DOC-0005", "DOC-0006", "DOC-0008"]
code_refs: ["services/certification/src/receipts.ts", "services/certification/src/receipt-service.ts", "services/certification/src/receipt-store.ts", "services/certification/src/receipt-recount.ts", "services/certification/src/acceptor-receipts.ts", "services/certification/test/receipts.test.ts"]
---

# Контракт SDK акцептора, квитанций и сигнала эмитенту

Черновик v0 для [STORY-0010](../../stories/story-0010-acceptor-receipts/index.md)
(квитанции и счётчики) и [STORY-0008](../../stories/story-0008-acceptor-sdk/index.md)
(проверка и сигнал эмитенту). Потребители — HTTP-сервис акцептора, Licensr,
независимый проверяющий, карточка сертификата и сервис доставки сигналов.

**Состояние.** Формат квитанции, дерево Меркла, файл эпохи и клиент отправки
([`receipts.ts`](../../../../services/certification/src/receipts.ts),
[`acceptor-receipts.ts`](../../../../services/certification/src/acceptor-receipts.ts)),
приём, хранение, cron эпох и Stats и proof API есть в коде. Состояние выпуска и
HTTP-маршруты — в [контракте API](certification-api.md#квитанции-акцептора).
Middleware проверки и сигнал эмитенту не реализованы.

## Проверка

- **[pilot-gate]** Middleware использует порядок проверки из
  [контракта HTTP-предъявления](presentation-signatures.md#проверка-у-акцептора).
  Действительность всей цепочки проверяется при допуске к каждой новой задаче.
  В пилоте при недоступном актуальном статусе проверка возвращает временную
  ошибку, а допуск откладывается. Итог уже допущенной задачи может быть
  опубликован после отзыва сертификата как исторический факт.

## Поведение квитанций, эпох и Stats

Вместо записей EAS на каждую задачу акцептор подписывает квитанции off-chain, а
Licensr публикует в Base корни эпох и накопительные счётчики. Оригиналы правил
поведения — в [STORY-0010](../../stories/story-0010-acceptor-receipts/index.md#правила):

| Правило | О чём |
|---|---|
| `STORY-0010/receipt-signing` | Когда подписываются `presented`, `completed`, `failed` |
| `STORY-0010/receipt-intake` | Очередь, пакеты, ответы `accepted` / `duplicate` / `invalid` |
| `STORY-0010/epoch-batch` | Сбор эпохи, публичный файл, запись `Receipt Batch` |
| `STORY-0010/receipt-proof` | Доказательство включения |
| `STORY-0010/daily-stats` | Суточные `Certificate Stats` и `Issuer Stats` |
| `STORY-0010/builder-code` | Суффикс ERC-8021 ([формат](eas-schemas.md#builder-code-erc-8021)) |
| `STORY-0010/trust-limits` | Что проверяемо публично и что нет |

Схемы EAS — в [контракте схем](eas-schemas.md#схемы-квитанций-и-счётчиков),
HTTP-маршруты — в [контракте API](certification-api.md#квитанции-акцептора).
Ниже — форматы, по которым акцептор, Licensr и проверяющий получают одинаковые байты.

- **[licensr-pays-gas]** Транзакции `Receipt Batch`, `Certificate Stats` и
  `Issuer Stats` отправляет и оплачивает Licensr; он же их `attester`.
  Акцептор подписывает только квитанции и газ не платит.
  Основание — [STORY-0010](../../stories/story-0010-acceptor-receipts/index.md#сейчас--требуется).

## Квитанция

### EIP-712

- **[receipt-typed-data]** Квитанция подписывается как EIP-712 с доменом
  `{ name: "Licensr Receipt", version: "1", chainId }` (без `verifyingContract`
  и `salt`) и `primaryType` `Receipt`. `chainId` — сеть EAS: `8453` или `84532`.

```text
Receipt(bytes32 certificateUid,address acceptor,uint8 kind,bytes32 jobIdHash,bytes32 requestHash,bytes32 agentSigHash,bytes32 receiptId,uint64 timestamp)
```

| Поле | Значение |
|---|---|
| `certificateUid` | UID предъявленного Agent Certificate |
| `acceptor` | Адрес акцептора, подписавшего квитанцию |
| `kind` | `1` presented, `2` completed, `3` failed |
| `jobIdHash` | Хеш идентификатора задачи: стабильный случайный идентификатор создаёт сервис, хеш привязан к сети и адресу акцептора |
| `requestHash` | Фиксирует подписанные данные предъявления, включая `nonce` ([DOC-0008](presentation-signatures.md)) |
| `agentSigHash` | Хеш подписи агента из предъявления |
| `receiptId` | Ключ дедупликации, см. ниже |
| `timestamp` | Время события по часам акцептора, Unix-секунды |

SDK принимает `jobIdHash`, `requestHash` и `agentSigHash` готовыми и сам их не
вычисляет (`[request-hash-format]` ниже). Тела запроса, задачи и результата и
полная подпись агента в квитанцию не входят.

- **[receipt-id]** `receiptId = keccak256(abi.encode(uint256 chainId, address acceptor, bytes32 requestHash, string slot))`,
  где `slot` равен `"presented"` для `kind = 1` и `"outcome"` для `kind = 2` и `3`.
  Квитанция, у которой `receiptId` не совпадает с вычисленным, отклоняется.
- **[receipt-signature]** `acceptorSig` — 65 байт `r ‖ s ‖ v`, где `v` равен
  `27` или `28`, а `s` лежит в `1 … n/2` порядка secp256k1 (low-s). Подписи с
  high-s, `v` = `0`/`1` и компактная 64-байтовая форма отклоняются. Адрес,
  восстановленный из подписи, равен `acceptor`.
- **[receipt-json]** JSON подписанной квитанции содержит ровно восемь полей
  таблицы и `acceptorSig`: без лишних и пропущенных. `bytes32`, адрес и подпись —
  hex в нижнем регистре с `0x`; `kind` и `timestamp` — числа, `timestamp` —
  целое от `0` до `2^53`. Допустимое окно времени при приёме задаёт
  `STORY-0010/receipt-intake`.

## SDK акцептора

[`createReceiptClient`](../../../../services/certification/src/acceptor-receipts.ts)
подписывает квитанции ключом акцептора и отправляет их в `POST /receipts`.
Решение о допуске и итоге принимает сервис акцептора: SDK подписывает то, что
сервис ему передал.

- **[sdk-queue]** SDK держит неподтверждённые квитанции в памяти, отправляет их
  пакетами от 1 до 100 (по умолчанию 100) и удаляет квитанцию из очереди после
  любого ответа по ней, включая `invalid`. Повторное создание квитанции, ещё
  стоящей в очереди, возвращает уже подписанную. Сохранять очередь между
  перезапусками должен сервис акцептора: `pending()` отдаёт её, параметр
  `initial` восстанавливает.
- **[sdk-retry]** При сетевой ошибке, таймауте и HTTP 5xx SDK повторяет тот же
  пакет с экспоненциальной паузой (по умолчанию 5 попыток, пауза от 500 мс,
  таймаут запроса 10 с). HTTP 4xx, включая `429`, и неверный формат успешного
  ответа не повторяются; квитанции остаются в очереди, а `ReceiptFlushError`
  несёт результаты ранее принятых пакетов.
- **[sdk-outcome]** Итог строится из квитанции `presented` этого же акцептора с
  верной подписью и повторяет её `certificateUid`, `jobIdHash`, `requestHash`,
  `agentSigHash`. Второй вызов итога для того же `requestHash` отклоняется в
  пределах жизни клиента и для итогов из `initial`. После перезапуска без
  сохранённого итога SDK этого не знает; окончательная проверка — у Licensr
  (`STORY-0010/receipt-intake`).

## Эпоха

- **[merkle-leaf]** Лист квитанции — `keccak256(keccak256(abi.encode(...)))` восьми
  полей `Receipt` в порядке и типах EIP-712 типа. Домен, typehash и `acceptorSig`
  в лист не входят. Двойной хеш листа совместим с `StandardMerkleTree` из
  OpenZeppelin.
- **[merkle-tree]** Листья эпохи упорядочены по паре `(certificateUid, receiptId)`
  по возрастанию. На каждом уровне соседние узлы объединяются попарно слева
  направо как `keccak256(min(a,b) ‖ max(a,b))`; последний узел уровня нечётной
  длины поднимается выше без изменений. При одном листе корень равен листу.
  Пустого дерева нет; повтор `receiptId` в эпохе недопустим. Доказательство —
  список соседей снизу вверх (на поднятом уровне соседа нет).
- Хеши листа и пар совместимы с проверкой `MerkleProof` OpenZeppelin, но форма
  дерева своя: **это не `StandardMerkleTree.of`**, и та же выборка листьев даст
  там другой корень. Проверять нужно доказательство от листа к корню, а корень
  пересобирать по `[merkle-tree]`.
- **[epoch-file]** Файл эпохи называется `epoch-<ISO-час>.jsonl.gz`, где ISO-час —
  начало эпохи в UTC вида `2026-12-06T13`; это же ID эпохи. Если предыдущая эпоха
  началась в тот же час, к ID добавляется `-` и `epochStart`, дополненный нулями
  до 16 цифр. Внутри — JSONL в UTF-8: по одной
  квитанции с подписью на строку в порядке листьев, каждая строка завершается
  `\n`. JSON без пробелов, ключи строго в порядке `certificateUid`, `acceptor`,
  `kind`, `jobIdHash`, `requestHash`, `agentSigHash`, `receiptId`, `timestamp`,
  `acceptorSig`. Сжатие — gzip level 6, байт OS заголовка (смещение 9) равен `0xff`.
- **[epoch-data-hash]** `dataHash` — `keccak256` опубликованных gzip-байтов.
  Проверяющий хеширует скачанные по `dataUri` байты как есть, а не распакованный
  и сжатый заново текст.

## Хранение и повторы на стороне Licensr

Реализация — [`receipt-service.ts`](../../../../services/certification/src/receipt-service.ts)
и [`receipt-store.ts`](../../../../services/certification/src/receipt-store.ts).

- **[receipt-storage]** Состояние лежит в закрытом Vercel Blob под префиксом
  `receipts/<chainId>/`; объекты создаются один раз, удаляются только маркеры `pending/`.
  Файлы эпох — в публичном Blob.

| Путь под префиксом | Содержимое |
|---|---|
| `by-id/<receiptId>.json` | Принятая квитанция |
| `pending/<receiptId>` | Маркер: квитанция ещё не опубликована |
| `proofs/<receiptId>.json` | Эпоха, UID Batch, корень, лист, доказательство, `dataUri` |
| `epoch-drafts/<ID прошлой эпохи или initial>.json` | Зафиксированный состав и границы следующей эпохи |
| `epochs/<epochId>.json` | Эпоха с подтверждённой записью `Receipt Batch` |
| `epoch-finalized/<epochId>.json` | Доказательства и индекс эпохи записаны |
| `certificates/<certificateUid>/<epochId>.json` | Индекс эпох сертификата |
| `stats/plans/<прошлый checkpoint или initial>.json` | Зафиксированный план суточной публикации |
| `stats/transactions/<epochId>/<смещение>.json` | UID и `txHash` подтверждённой части плана |
| `stats/certificate/<uid>/<epochId>.json`, `stats/issuer/<uid>/<epochId>.json` | Опубликованные значения и UID записи Stats |
| `stats/checkpoints/<epochId>.json` | Эпохи по эту включительно учтены в Stats |
| `epochs/epoch-<epochId>.jsonl.gz` (**публичный** Blob) | [Файл эпохи](#эпоха) |

- **[epoch-bounds]** `epochEnd` — время запуска cron, собравшего черновик, `epochStart` —
  `epochEnd` предыдущей эпохи. У первой эпохи `epochStart = epochEnd − RECEIPT_EPOCH_SECONDS`.
  Квитанция, принятая после фиксации черновика, попадает в одну из следующих эпох.
- **[epoch-retry]** Повтор после сбоя продолжает тот же черновик: тот же состав,
  границы и постоянный URL. Уже загруженный файл переиспользуется, если в нём те же
  квитанции; `dataHash` считается по сохранённым байтам. Если подтверждённая эпоха
  сохранена, но не завершена, следующий запуск дописывает доказательства без новой
  транзакции и новую эпоху в этом запуске не начинает.
- **[duplicate-batch]** Если `Receipt Batch` подтверждён, а `epochs/<epochId>.json`
  сохранить не удалось (или тот же черновик одновременно обработали два экземпляра),
  в EAS может появиться вторая запись той же эпохи. Сервис ссылается на сохранённую.
  Проверяющий считает записи с одним `dataHash` одной эпохой; различие у них границ,
  `root` или `count` — ошибка проверки.
- **[stats-retry]** План суточной публикации отправляется частями до 200 записей,
  каждая часть — отдельная транзакция `multiAttest`. Повтор пропускает части с
  сохранённым результатом. Сбой между подтверждением и сохранением результата
  может создать повторные записи Stats с теми же значениями
  ([`[stats-latest]`](eas-schemas.md#схемы-квитанций-и-счётчиков): значения не складываются).
- Stats получают только записи схемы Agent Certificate, чей родитель — Master
  Certificate того же эмитента; прочие `certificateUid` в счётчики не входят.

## Счётчики и независимая проверка

Значения полей, `recipient` и `refUID` — в
[контракте схем](eas-schemas.md#схемы-квитанций-и-счётчиков), частоту публикации
задаёт `STORY-0010/daily-stats`, шаги пересчёта —
[сценарий 6 STORY-0010](../../stories/story-0010-acceptor-receipts/index.md#сценарии).
При пересчёте применяются `[receipt-json]`, `[receipt-id]`, `[receipt-signature]`,
`[merkle-leaf]`, `[merkle-tree]`, `[epoch-data-hash]` и `[duplicate-batch]`.
Скрипт — [`verify-receipts`](../development.md).

## Тестовый вектор

Из [`receipts.test.ts`](../../../../services/certification/test/receipts.test.ts).
Приватный ключ — тестовый, `bytes32` со значением `1`; `chainId = 8453`;
`acceptor = 0x7e5f4552091a69125d5dfcb7b8c2659029395bdf`. В таблице числа в
колонках `certificateUid`, `jobIdHash`, `requestHash`, `agentSigHash` — значения
`bytes32` (big-endian, `11` = `0x00…0b`).

| № | `kind` | `certificateUid` | `jobIdHash` | `requestHash` | `agentSigHash` | `timestamp` |
|---|---|---|---|---|---|---|
| 1 | 1 | 2 | 11 | 21 | 31 | 1796562000 |
| 2 | 2 | 2 | 11 | 21 | 31 | 1796562001 |
| 3 | 1 | 1 | 12 | 22 | 32 | 1796562002 |
| 4 | 1 | 1 | 13 | 23 | 33 | 1796562003 |
| 5 | 1 | 3 | 14 | 24 | 34 | 1796562004 |

| № | `receiptId` | Лист |
|---|---|---|
| 1 | `0x09e8136014da9d0fd9bfbbb167feac2245a323c4093a5f6306ceb7289213695d` | `0xc758ce2ee3608308fab4127a0f3c62027972ea8d37a2e2d4c5635d86520b2e8f` |
| 2 | `0x7ace4e8080a2cdb392e3b78031f6d716fa18741c5723c743b9e4e239f3ab3ba4` | `0x0c3dcb4af2b426fa5b13c48f74144d1290431a8d3754c08b6b828b3802848bc6` |
| 3 | `0x5ce51fbe496f05f76c48826db148f106454d237487d2328a1da2020a62225f6d` | `0xdd0bfd23f613d05bf95cdfba33571c0d60f4b15815c0599b52a82f4e16eece36` |
| 4 | `0xd35af2911b4eaf4b6246593a20e57928960a4044363d1575c6f47df9e8dd688a` | `0x75c0dff1941ac584fca86feb33af2bda87e8ebdc21cccf18ff5dae31d6d10afe` |
| 5 | `0x2808d926ec3c49e4e21030442e9787da8c6db093b91346d671ddb4bb3890d7f0` | `0xa741eb6ddb2559fc7dfae57ba026e84614f2a3227b97532aa2de45ff75b70a44` |

- `acceptorSig` квитанции 1:
  `0xa45b8399fd2a5c6ffbd28139a3b76198350fc10e955fa12a3ea96f71601b37f329b7c66809f6846f4d41d2cf9c8038e860062dd9008cf8d11fe21a52d56566621c`
- Эпоха из квитанций 1–3 (`N = 3`), порядок листьев 3, 1, 2:
  - `root = 0x4610b57a90e7bef190979928f20b2bafc103204c89dd434c6fdc4c675ad32fac`
  - `keccak256` распакованного JSONL: `0x28786f89e2e7521406528ce5db2deffe541a63f3d8bc1ee10a9986b3c4ed005f`
  - `dataHash = 0xa9877cc828a2b78d18415c163bbb4c1a3290c06699c18952dec326ed26c5f502`
- Эпоха из квитанций 1–5 (`N = 5`), квитанция 5 последняя:
  - `root = 0x0369e1526eb3e33bcf99c8ef5fa5571202d5709b10c527f440aab55c12f0fb7b`
  - доказательство квитанции 5: `[0x6cc34ce2a1392baebc4dac5c2f1e7f110c50aade7dec5fa635369a74d6dbc7c0]`

## Сигнал эмитенту

- **[issuer-signal]** Акцептор подписывает сигнал с уникальным ID, сетью и
  UID Agent Certificate, `jobIdHash`, причиной и идентификатором закрытого
  пакета доказательств и его хешем. Подпись покрывает также опциональные UID допуска и итога,
  если они известны. Licensr проверяет подпись и полномочие акцептора, проверяет
  присланные ссылки на совпадение с сертификатом, задачей и акцептором и
  определяет получателя по `attester` Agent Certificate. SDK получает ID сигнала
  и статус `queued`, `delivered` или `delivery_failed`. Повтор с тем же ID
  и содержимым продолжает доставку существующего сигнала или возвращает его
  статус. Licensr ставит `delivered` после подтверждения приёма выбранным
  каналом. Licensr сверяет хеш пакета при приёме. Пакет доказательств доступен
  только эмитенту и уполномоченным
  участникам разбора. Сигнал и доступ к доказательствам обрабатываются вне
  Base, в том числе когда транзакция допуска ещё не подтверждена.

Текст `[issuer-signal]` написан до замены записей по задаче квитанциями: отдельных
UID допуска и итога в новом формате нет (`[signal-references]` ниже).

## Замены требований

Основание всех замен — [STORY-0010](../../stories/story-0010-acceptor-receipts/index.md#влияние-на-документацию)
(решение 06.12.2026). Схемы `Access Granted` и `Work Outcome` не регистрировались,
миграции данных нет.

| Прежнее | Новое |
|---|---|
| `DOC-0015/grant-record` | `STORY-0010/receipt-signing` |
| `DOC-0015/outcome-record` | `STORY-0010/receipt-signing` |
| `DOC-0015/idempotent-publication` | `STORY-0010/receipt-intake` |
| `DOC-0015/history-index` | `STORY-0010/epoch-batch`, `STORY-0010/receipt-proof`, `STORY-0010/daily-stats` |
| `DOC-0015/gas-payer` (открытый вопрос) | `DOC-0015/licensr-pays-gas` |

## Вопросы перед пилотом

Not decided: [trusted-acceptors] Кто утверждает адреса акцепторов и как
проверяются исторические записи после замены ключа или исключения из списка?
Для MVP STORY-0010 allowlist — список адресов в конфигурации Licensr
(`RECEIPT_ACCEPTORS`); кто его утверждает, не решено.

Not decided: [request-hash-format] Какими точно формулами вычисляются
`jobIdHash`, `requestHash` и `agentSigHash` из предъявления DOC-0008? Без этого
два независимых акцептора могут хешировать по-разному; вектора для этих хешей нет.

Not decided: [signal-references] На что ссылается сигнал эмитенту вместо UID
допуска и итога: на `receiptId` квитанций или ни на что, кроме `jobIdHash`?

Not decided: [issuer-channel] Какой авторизованный канал использует пилот для
доставки эмитенту и какое подтверждение приёма возвращает этот канал?

Not decided: [evidence-retention] Какие материалы можно приложить к сигналу
и сколько хранится закрытый пакет доказательств?
