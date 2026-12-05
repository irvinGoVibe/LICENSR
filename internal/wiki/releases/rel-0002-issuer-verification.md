---
schema_version: 2
id: "REL-0002"
project: "licensr"
kind: "release"
title: "Проверка аккредитации и сертификатов по ENS-имени эмитента"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: "2026-12-05"
sources: ["internal/wiki/stories/story-0004-ens-names.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "8a8f370a2de6dc79b6660277db2d3e457f66efff"
deployed_at: "2026-12-05T15:24:04.608Z"
feature_ids: ["FEAT-0004"]
story_ids: ["STORY-0004"]
evidence: ["https://vercel.com/irvingovibes-projects/licensr-certification/CPNatZ3EuBrsdv3sT8dgQnhJ3vcC", "https://licensr.evallens.io/verify", "https://licensr.evallens.io/names/ax1.licensr.eth/issuer", "https://licensr.evallens.io/names/irvin.licensr.eth/verify"]
related_ids: ["DOC-0005"]
---

# Проверка аккредитации и сертификатов по ENS-имени эмитента

## Содержание

В [Verify](https://licensr.evallens.io/verify) по ENS-имени эмитента видны
аккредитация, Master Certificates и сертификаты агентов. Для известных методик
Licensr показывает условия аттестации после сверки хеша с Master Certificate.

## Развёртывание

Публичный домен назначен деплою `dpl_CPNatZ3EuBrsdv3sT8dgQnhJ3vcC`.
В поле `commit` указан базовый коммит предыдущего продакшена. CLI-сборка
включает поверх него проверенные изменения API, индексатора, страницы Verify,
методик и тестов. SHA-256 этих файлов с путями зафиксирован в метаданных
`verifyPatchSha256` деплоя
`c1d596d7446f287ae94a46fd0a56e373f36884db73151235eb7d4c7e9e8e5f15`.
Сборка была развёрнута до публикации изменений в Git.

## Проверка доступности

- TypeScript и Vitest для выпускной сборки прошли. 91 тест прошёл, один пропущен.
- Публичный Verify в Safari по `ax1.licensr.eth` показал бессрочную
  аккредитацию и две программы со всеми критериями. Связанный сертификат
  агента #1233943 открылся из списка со статусом Valid и результатом 2/2.
- Публичный API подтвердил поиск сертификата по `irvin.licensr.eth` и через
  адрес кошелька. Проверка подтвердила совпадение манифеста.
- Проверки использовали чтение Ethereum и Base.

## Откат

Предыдущая сборка `dpl_7q7MQo1qGGFM5W62DSkbzrmyWLgz` доступна в Vercel для
повторного назначения публичному домену.

## Документация

[Контракт API](../architecture/contracts/certification-api.md#расширение-ens)
