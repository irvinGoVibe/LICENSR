---
schema_version: 2
id: "REL-0006"
project: "licensr"
kind: "release"
title: "Программа AX1 Public Q-Verdict x402 в Studio"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["services/studio-web/SCOPE.md", "internal/wiki/stories/story-0008-issuer-workspace-mvp/index.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "9d24e7c9e33baf980b29c7220a52318f4629bb89"
deployed_at: "2026-12-06T13:41:15Z"
feature_ids: ["FEAT-0001"]
story_ids: ["STORY-0008"]
evidence: ["https://licensr.evallens.io/studio/", "https://licensr.evallens.io/names/ax1.licensr.eth/issuer", "https://licensr.evallens.io/certificates/0x59169365a373892addee5c37b7a571c82e1ed461459ae41eedbfce29d5e5347b/verify"]
related_ids: []
---

# Программа AX1 Public Q-Verdict x402 в Studio

В Workflows добавлена программа AX1 Public Q-Verdict x402 версии 1.0. В Results видны опубликованные сертификаты агента, в Rules — критерий и порог 2 из 2, в Certificates — Master Certificate и ссылки на проверку Agent Certificates. Данные поступают из публичного профиля AX1 в Verify.

## Развёртывание

Поле `commit` указывает базу рабочего дерева. Точный состав выпущенной клиентской сборки зафиксирован в описи архива `studio-ax1-7940d65f8f6f` на VPS. SHA-256 архива `7940d65f8f6f6801703fd2cf79ff9cb60094793397b01d31ea87ea084724427e`. SHA-256 активного `index.html` `04d739d06f7fe5ca77c1a4140bdeba1fca94aa5f02716dfd85a8ab5685ca493a`.

## Проверка и границы

Статическая сборка прошла. Проверены публичная сборка, ответ Verify и отбор программы по Master UID и версии. Verify вернул действующий сертификат агента №1233943 и результат 2 из 2. Проверки проводились через HTTP. Проведение платной проверки и выпуск сертификатов в данном выпуске не запускались.

## Откат

Предыдущая статика сохранена в каталоге выпуска `previous-studio`. Для отката поменять местами активную сборку и предыдущую под тем же замком выкладки. Сервис и база данных для этого выпуска не менялись.
