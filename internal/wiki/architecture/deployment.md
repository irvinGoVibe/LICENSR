---
schema_version: 2
id: "DOC-0007"
project: "licensr"
kind: "reference"
title: "Развёртывание и эксплуатация сервиса сертификации"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/stories/story-0001-certification-module.md"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003"]
related_ids: ["STORY-0001", "DOC-0005", "DOC-0006"]
---

# Развёртывание и эксплуатация сервиса сертификации

## Назначение
Где работает сервис сертификации, как настроен, как хранятся ключи и как его
обслуживать. Состояние: **решено, не развёрнуто**. Проект Vercel не создан.

## Устройство
- **Хостинг:** Vercel Functions, приложение Hono на Node.js.
- **Состояние:** нет. Ни БД, ни диска, ни очередей; источник истины — EAS.
- **Зависимости:** RPC Base Sepolia и контракт EAS ([параметры](contracts/eas-schemas.md)).
- **Время запроса:** запись ждёт подтверждения транзакции; лимит длительности функции
  нужно проверить при настройке проекта.

## Среды

| Среда | Где | Сеть | Назначение |
|---|---|---|---|
| local | `npm run dev` | Base Sepolia | Разработка |
| preview | Vercel preview на ветку | Base Sepolia | Проверка PR |
| staging | Vercel production-деплой проекта | Base Sepolia | Демонстрация MVP |

Production на mainnet вне MVP. Все среды MVP пишут в одну тестовую сеть; тестовые
записи разных сред различаются только UID.

## Переменные окружения

| Переменная | Секрет | Значение |
|---|---|---|
| `RPC_URL` | Нет | RPC Base Sepolia |
| `EAS_ADDRESS` | Нет | Адрес контракта EAS |
| `SCHEMA_UID_ACCREDITATION` | Нет | UID схемы |
| `SCHEMA_UID_MASTER` | Нет | UID схемы |
| `SCHEMA_UID_AGENT` | Нет | UID схемы |
| `LICENSR_PRIVATE_KEY` | **Да** | Ключ Licensr: подписывает аккредитации, платит газ |
| `ADMIN_TOKEN` | **Да** | Доступ к admin-методам |

`RPC_URL` и `EAS_ADDRESS` по умолчанию — значения Base Sepolia. `PORT` — только для локального
сервера. `ISSUER_PRIVATE_KEY` и `API_URL` читают только скрипты эмитента и e2e, сервису они не нужны.
Шаблон — [`services/certification/.env.example`](../../../services/certification/.env.example).

Доверенный адрес Licensr выводится из `LICENSR_PRIVATE_KEY`. Локально значения
лежат в `.env`, в Vercel — в Environment Variables проекта. В Git — только
`.env.example` без значений.

## Ключи и безопасность

| Ключ | У кого | Для чего |
|---|---|---|
| Ключ Licensr | Env сервиса | Аккредитации, отправка всех транзакций |
| Ключ эмитента | Эмитент, вне сервиса | Подпись выпуска и отзыва |
| Ключ предъявления | Сертификант, вне сервиса | `recipient` сертификата агента |

- Ключ Licensr в env допустим только для тестовой сети. Перед mainnet — KMS или
  отдельный подписант.
- При утечке `ADMIN_TOKEN`: сменить переменную и передеплоить.
- При утечке ключа Licensr: отозвать все аккредитации, создать новый ключ, обновить
  доверенный адрес в [параметрах сети](contracts/eas-schemas.md) и выпустить аккредитации заново.
  Ранее выпущенные сертификаты станут недействительны.

## Эксплуатация
- **Регистрация схем:** разово на сеть, скриптом; UID — в параметры сети и env.
- **Газ:** держать тестовый ETH на адресе Licensr; при нехватке записи падают с `chain_unavailable`.
- **Проверка работоспособности:** `GET /certificates/:uid/verify` для известного тестового сертификата.
- **Деплой:** push ветки → preview; merge в `main` → staging. Откат — Promote предыдущего деплоя в Vercel.
  Записи EAS при откате не откатываются.

## Основания и ограничения
Выбор Vercel согласован в сессии 04.12.2026. Лимиты функций, регион и настройки
проекта Vercel не проверены. Процедура выпуска — [окружения и релизы](../processes/environments-and-releases.md).

Not decided: [vercel-project-owner] На каком аккаунте или команде Vercel создаём проект?
