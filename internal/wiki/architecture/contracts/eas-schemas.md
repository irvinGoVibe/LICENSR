---
schema_version: 2
id: "DOC-0006"
project: "licensr"
kind: "reference"
title: "Схемы EAS и сетевые параметры сертификации"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-06"
verified_at: null
sources: ["internal/wiki/stories/story-0001-certification-module.md", "https://docs.attest.org/docs/quick--start/contracts", "internal/wiki/stories/story-0010-acceptor-receipts/index.md", "services/certification/src/schemas.ts", "services/certification/src/builder-code.ts", "services/certification/scripts/register-schemas.ts", "https://eips.ethereum.org/EIPS/eip-8021"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003", "FEAT-0006"]
related_ids: ["STORY-0001", "DOC-0005", "DOC-0007", "DEC-0001", "STORY-0006", "STORY-0010", "DOC-0016"]
---

# Схемы EAS и сетевые параметры сертификации

## Назначение
Оригинал схем записей сертификации и параметров сети. Нужен сервису и любому
акцептору, который проверяет цепочку сам. Устройство цепочки — в
[техническом контексте](../technical-context.md).

## Схемы

Все схемы без resolver (`0x000…000`), `revocable: true`.

| Запись | Строка схемы | Подписант | `recipient` | `refUID` |
|---|---|---|---|---|
| Issuer Accreditation | `string methodologyId,string scope` | Licensr | Кошелёк эмитента | — |
| Master Certificate | `string assessmentId,string assessmentVersion,bytes32 assessmentHash,string scope,string criteria` | Эмитент | `0x000…000` | Issuer Accreditation |
| Agent Certificate | `string agentId,bytes32 codeDigest,bytes32 reportHash,string results` | Эмитент | Ключ предъявления сертификанта | Master Certificate |

`codeDigest` — версия агента: `keccak256` канонического JSON манифеста агента v0 (хеши `bytes32` внутри манифеста приводятся к нижнему регистру)
([DEC-0001](../../decisions/dec-0001-agent-manifest-and-black-box-assessment.md)). С STORY-0002 его считает сервис
из поля `manifest` запроса выпуска ([контракт API](certification-api.md)); эмитент хеш не присылает.
Имя поля сохранено, схема не меняется.

`recipient` Agent Certificate — ключ предъявления, подтверждённый подписью согласия держателя (STORY-0002).

Для новых выпусков в локальной реализации [STORY-0006](../../stories/story-0006-erc8004-agent-card.md)
`agentId` — ID в Identity Registry ERC-8004 на Base, `eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432:<номер>`.
Состояние выпуска фиксируется в Story. Существующие записи читаются из той же схемы.

`criteria` и `results` — канонический JSON (ключи по алфавиту, без пробелов): поля аттестации
и оценки агента по ним ([контракт API](certification-api.md)).

Срок — поле `expirationTime` записи. Изменение строки схемы даёт новый UID схемы:
это breaking change, нужна Story.

## Схемы квитанций и счётчиков

Целевое поведение [STORY-0010](../../stories/story-0010-acceptor-receipts/index.md):
строки схем и кодировщики есть в
[`schemas.ts`](../../../../services/certification/src/schemas.ts) (`676d676`),
публикация записей реализуется, схемы нигде не зарегистрированы. Как и схемы выше:
без resolver, `revocable: true`.

| Запись | Строка схемы | Подписант | `recipient` | `refUID` | Частота |
|---|---|---|---|---|---|
| Receipt Batch | `bytes32 root,uint64 epochStart,uint64 epochEnd,uint32 count,bytes32 dataHash,string dataUri` | Licensr | `0x000…000` | — | Раз в эпоху, если в ней есть квитанции |
| Certificate Stats | `uint64 presented,uint64 completed,uint64 failed,uint64 upToEpoch` | Licensr | `0x000…000` | Agent Certificate | Раз в сутки, только для изменившихся сертификатов |
| Issuer Stats | `uint64 issued,uint64 presented,uint64 completed,uint64 failed` | Licensr | `0x000…000` | Master Certificate | Раз в сутки, только для изменившихся эмитентов |

- **[receipt-batch-data]** `Receipt Batch` описывает одну эпоху: `root` и
  `dataHash` строятся по [формату эпохи](acceptor-sdk.md#эпоха), `count` — число
  квитанций, `epochStart` и `epochEnd` — границы эпохи, `dataUri` — постоянный
  публичный URL файла эпохи.
- **[stats-latest]** Счётчики в `Certificate Stats` и `Issuer Stats`
  накопительные: текущее значение — последняя запись этой схемы от доверенного
  адреса Licensr по данному `refUID`. Значения записей не складываются.
- Порядок сбора эпохи и суточной публикации одной транзакцией `multiAttest` —
  `STORY-0010/epoch-batch` и `STORY-0010/daily-stats`.

| Запись | UID схемы (`npm run register-schemas -- --dry-run`) |
|---|---|
| Receipt Batch | `0x4291f33a31b4ab253ac42262f1c479d5def8e6f5de9d624a7f035f55e2c76bfe` |
| Certificate Stats | `0xde3ca3f209352e3f04c9356490ec28815df28abe86d037c4026cb53ccd6cc682` |
| Issuer Stats | `0x31720d4d02cf6cbc40adcdb02dcb1c92679a0ec46b99766b0d5e845b0ddaad97` |

UID вычисляется из строки схемы, resolver и `revocable` и не зависит от сети.
**Регистрация не выполнена ни в Base Sepolia, ни в Base mainnet**; транзакций нет.
По [STORY-0010](../../stories/story-0010-acceptor-receipts/index.md#выпуск-и-откат)
сначала Sepolia, затем mainnet отдельным шагом. Скрипт
[`register-schemas.ts`](../../../../services/certification/scripts/register-schemas.ts)
выбирает сеть по `CHAIN_ID` и регистрирует отсутствующие схемы.

## Builder code ERC-8021

Суффикс добавляется в конец calldata транзакций Licensr
(требование — `STORY-0010/builder-code`).

- **[builder-code-suffix]** Формат — ERC-8021, Schema 0:
  `data ‖ codes (ASCII) ‖ codesLength (1 байт) ‖ 0x00 (schemaId) ‖ 0x80218021802180218021802180218021`.
  Licensr передаёт один код из env `BUILDER_CODE`: печатные ASCII-символы без
  запятых и пробелов, не длиннее 255 байт. Пустое значение — calldata без суффикса.

В коде ([`builder-code.ts`](../../../../services/certification/src/builder-code.ts),
`676d676`) суффикс получают записи и отзывы EAS (включая делегированные и
`multiAttest`), транзакции ERC-8004, записи ENS и скрипта ENS, регистрация схем.
Ретранслятор модуля spend-guard ([deployment](../deployment.md#ретранслятор-story-0003)),
отправляющий отдельным ключом, суффикс не добавляет. Значение кода не назначено
(`STORY-0010/builder-code` в [открытых вопросах](../../stories/story-0010-acceptor-receipts/index.md#открытые-вопросы)),
атрибуция в base.dev не проверена.

## Сети

| Параметр | Base mainnet |
|---|---|
| Chain ID | `8453` |
| EAS | `0x4200000000000000000000000000000000000021` |
| SchemaRegistry | `0x4200000000000000000000000000000000000020` |
| ERC-8004 Identity Registry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` ([реестр](https://basescan.org/address/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432)) |
| ERC-8004 Reputation Registry | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` ([реестр](https://basescan.org/address/0x8004BAa17C55a88189AE136b182e5fdA19dE9b63)) |
| Публичный RPC | `https://mainnet.base.org` |
| UID схемы Issuer Accreditation | `0x4f4a158eb0d0042df2a9b83abfc5a2601df9b7ec717f6e5d0e15ed73d1618388` ([tx](https://basescan.org/tx/0x987a7f76bed99804186ed8fdc9b58566cea4010dfc69f4d5435c60b392a57ddd)) |
| UID схемы Master Certificate | `0xe0eebbfac7ed6842364baab3321401b4c22c0b207f23192a56690c08a8a969a5` ([tx](https://basescan.org/tx/0x9f8b1c3c8ce06d6617da5d25ebd6042cb4ad945b52a166fdbf5cc3fd33206faa)) |
| UID схемы Agent Certificate | `0x27716f1b316ff6415050a4012a3002f18794163f5776643ad2c35836b7671b83` ([tx](https://basescan.org/tx/0x5f636d07889fd2c834e3f3c8df242bd2a3831bb341be33170a2e30504aead842)) |
| Доверенный адрес Licensr | `0x05C15EA07dEf6a37C327A5a0C66CaE62FC376Cc0` |

UID схем и адрес Licensr вносятся после регистрации со ссылкой на транзакцию.
Доверенный адрес Licensr — публичный параметр для акцепторов; перед подключением
внешних акцепторов эту таблицу нужно опубликовать в `public/`.

## История схем
С 05.12.2026 Master Certificate и Agent Certificate получили поля `criteria` и `results`.
Прежние схемы (`0xb7e99f3b…`, `0x526f1f9b…`) остались в сети, сервис их не читает.

С 06.12.2026 (STORY-0010, `676d676`) в коде добавлены схемы Receipt Batch,
Certificate Stats и Issuer Stats; в сетях они не зарегистрированы. Прежние три
схемы не менялись. Предложенные ранее `Access Granted` и `Work Outcome`
не регистрировались и [заменены квитанциями](acceptor-sdk.md#замены-требований).

## Основания и ограничения
Адреса EAS и SchemaRegistry взяты из [списка развёртываний EAS](https://docs.attest.org/docs/quick--start/contracts),
те же адреса у Base mainnet. Сверено 05.12.2026 запросами к `https://mainnet.base.org`: chain ID `8453`,
оба контракта отвечают, EIP-712 домен EAS — версия `1.3.0` (SDK определяет её сам).
С 05.12.2026 MVP работает на Base mainnet вместо Base Sepolia ([deployment](../deployment.md#среды)).

Для STORY-0010 код принимает `CHAIN_ID=84532` (Base Sepolia, RPC
`https://sepolia.base.org`, те же адреса EAS и SchemaRegistry). В этой конфигурации
реестры ERC-8004 отсутствуют, а ENS доступен только на чтение. Сквозной прогон
в Sepolia не выполнялся.
