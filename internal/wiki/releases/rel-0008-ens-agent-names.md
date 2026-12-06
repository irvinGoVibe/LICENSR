---
schema_version: 2
id: "REL-0008"
project: "licensr"
kind: "release"
title: "Переименование агентов и резерв ENS-имён"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["internal/wiki/stories/story-0004-ens-names.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "dd8b2eb77e3a97c311b6c748198034e4aa0b9d8d"
deployed_at: "2026-12-06T15:03:37.194Z"
feature_ids: ["FEAT-0003", "FEAT-0004"]
story_ids: ["STORY-0004"]
evidence: ["https://github.com/irvinGoVibe/LICENSR/commit/dd8b2eb77e3a97c311b6c748198034e4aa0b9d8d", "https://licensr-site-kzj9k71ao-irvingovibes-projects.vercel.app", "https://licensr.evallens.io/certificates/0x59169365a373892addee5c37b7a571c82e1ed461459ae41eedbfce29d5e5347b/verify"]
related_ids: []
---

# Переименование агентов и резерв ENS-имён

## Содержание

Сервис проверяет привязку ENS-имени к токену ERC-8004 при переименовании и применяет список из 157 зарезервированных меток к первой выдаче и переименованию. Контракт поведения описан в [STORY-0004](../stories/story-0004-ens-names.md#зарезервированные-метки-агентов).

## Развёртывание

Vercel выпустил коммит `dd8b2eb77e3a97c311b6c748198034e4aa0b9d8d` из GitHub `main` в проекте `licensr-site`. Деплой `dpl_Buy6e2ji4L1aFNE1zFMFVdvNkrUD` достиг состояния `READY` и обслуживал `licensr.evallens.io` и `licensr-certification.vercel.app` при проверке.

## Проверка доступности

- В production ручная выдача `ApPlE` и переименование в `NoVa.licensr.eth` вернули `409 name_reserved`. Запрос на переименование без авторизации вернул `401 unauthorized`.
- Публичный API вернул `200` и `valid` для существующего Agent Certificate.
- На выпускном коммите прошли сборка Next.js, TypeScript и 242 теста. Тест SpendGuard с локальным форком Base пропущен. Сценарий автоматической выдачи сертификата с зарезервированной меткой покрыт тестом с подменой сети.
- Успешную запись или отвязку в Ethereum mainnet не запускали. Повторная выдача старого имени после отвязки остаётся непроверенной.

## Откат

Предыдущая production-сборка в Vercel — `dpl_FtN2tDCB7QdJrLFbzv6Ebvhyr3uJ` на коммите `dce389a36ed58f46668a7900752c41b547ed8378`. Откат не выполнялся.
