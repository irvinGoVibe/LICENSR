---
schema_version: 2
id: "DOC-0006"
project: "licensr"
kind: "reference"
title: "Схемы EAS и сетевые параметры сертификации"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-04"
verified_at: null
sources: ["internal/wiki/stories/story-0001-certification-module.md", "https://docs.attest.org/docs/quick--start/contracts"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003"]
related_ids: ["STORY-0001", "DOC-0005", "DOC-0007"]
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
| Master Certificate | `string assessmentId,string assessmentVersion,bytes32 assessmentHash,string scope` | Эмитент | `0x000…000` | Issuer Accreditation |
| Agent Certificate | `string agentId,bytes32 codeDigest,bytes32 reportHash` | Эмитент | Ключ предъявления сертификанта | Master Certificate |

Срок — поле `expirationTime` записи. Изменение строки схемы даёт новый UID схемы:
это breaking change, нужна Story.

## Сети

| Параметр | Base mainnet |
|---|---|
| Chain ID | `8453` |
| EAS | `0x4200000000000000000000000000000000000021` |
| SchemaRegistry | `0x4200000000000000000000000000000000000020` |
| Публичный RPC | `https://mainnet.base.org` |
| UID схемы Issuer Accreditation | `0x4f4a158eb0d0042df2a9b83abfc5a2601df9b7ec717f6e5d0e15ed73d1618388` ([tx](https://basescan.org/tx/0x987a7f76bed99804186ed8fdc9b58566cea4010dfc69f4d5435c60b392a57ddd)) |
| UID схемы Master Certificate | `0xb7e99f3bbba39c1aea3a6d2eed174a591602a1ed0ed6d093312a2032b1a84f8b` ([tx](https://basescan.org/tx/0xcc159b9b10d20e152fad8e3925987c771dc431cef85b36de174ef7896bbd7299)) |
| UID схемы Agent Certificate | `0x526f1f9bebdcf632e39207eb72a9a249109cc5c236cc8e6b50f7a13e25565cd5` ([tx](https://basescan.org/tx/0x762587e53826c2942520e081e50f138ea53d25eca929272794a7e277becba6f4)) |
| Доверенный адрес Licensr | `0x05C15EA07dEf6a37C327A5a0C66CaE62FC376Cc0` |

UID схем и адрес Licensr вносятся после регистрации со ссылкой на транзакцию.
Доверенный адрес Licensr — публичный параметр для акцепторов; перед подключением
внешних акцепторов эту таблицу нужно опубликовать в `public/`.

## Основания и ограничения
Адреса EAS и SchemaRegistry взяты из [списка развёртываний EAS](https://docs.attest.org/docs/quick--start/contracts),
те же адреса у Base mainnet. Сверено 05.12.2026 запросами к `https://mainnet.base.org`: chain ID `8453`,
оба контракта отвечают, EIP-712 домен EAS — версия `1.3.0` (SDK определяет её сам).
С 05.12.2026 MVP работает на Base mainnet вместо Base Sepolia ([deployment](../deployment.md#среды)).
