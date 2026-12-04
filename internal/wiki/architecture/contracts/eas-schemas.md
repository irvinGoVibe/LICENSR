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

| Параметр | Base Sepolia |
|---|---|
| Chain ID | `84532` |
| EAS | `0x4200000000000000000000000000000000000021` |
| SchemaRegistry | `0x4200000000000000000000000000000000000020` |
| Публичный RPC | `https://sepolia.base.org` |
| UID схемы Issuer Accreditation | Не зарегистрирована |
| UID схемы Master Certificate | Не зарегистрирована |
| UID схемы Agent Certificate | Не зарегистрирована |
| Доверенный адрес Licensr | Не создан |

UID схем и адрес Licensr вносятся после регистрации со ссылкой на транзакцию.
Доверенный адрес Licensr — публичный параметр для акцепторов; перед подключением
внешних акцепторов эту таблицу нужно опубликовать в `public/`.

## Основания и ограничения
Адреса EAS и SchemaRegistry взяты из [списка развёртываний EAS](https://docs.attest.org/docs/quick--start/contracts),
версия 1.2.0 для Base Sepolia. Chain ID и RPC — из документации Base, не сверены в этой сессии.
Mainnet вне MVP.
