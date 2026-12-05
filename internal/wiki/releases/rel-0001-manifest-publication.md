---
schema_version: 2
id: "REL-0001"
project: "licensr"
kind: "release"
title: "Публикация манифеста после выпуска сертификата"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: "2026-12-05"
sources: ["internal/wiki/stories/story-0005-manifest-publication.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "staging"
commit: "55a9628b0c4e42e7cac503009f9db41b5b26d143"
deployed_at: "2026-12-05T02:38:26+00:00"
feature_ids: ["FEAT-0003"]
story_ids: ["STORY-0005"]
evidence: ["https://vercel.com/irvingovibes-projects/licensr-certification/14RqmUgwJd6Rwej5vPVcN4uY9dFN", "https://basescan.org/tx/0x5eda9c424e013cb669dd346b0b43df44e94c3754ae891d38985c691ae6a3f9c9", "https://licensr-certification.vercel.app/certificates/0x9d41acf31e14b9e026613542b7fadec04c69351ed8e2581290dcef7f2aa58d92/verify", "https://licensr-certification.vercel.app/manifests/0x950f37d0895cc97618a4533694075a6823b1ea0ad8ded1ce82b81ee231cda59d", "https://vzehvaibm9dp9ydm.public.blob.vercel-storage.com/manifests/0x950f37d0895cc97618a4533694075a6823b1ea0ad8ded1ce82b81ee231cda59d.json"]
related_ids: ["DOC-0005", "DOC-0007"]
---

# Публикация манифеста после выпуска сертификата

## Содержание

Выпущена [STORY-0005](../stories/story-0005-manifest-publication.md). Licensr
публикует манифест после подтверждения Agent Certificate в EAS и сверяет
хеш опубликованной копии при проверке сертификата.

## Развёртывание

Сборка [`55a9628`](https://github.com/irvinGoVibe/LICENSR/commit/55a9628b0c4e42e7cac503009f9db41b5b26d143) развёрнута в Vercel Production
демо-сервиса, который в реестре проекта обозначен как staging. Домен
`licensr-certification.vercel.app` назначен этому деплою в `2026-12-05T02:38:26+00:00`.
[Деплой Vercel](https://vercel.com/irvingovibes-projects/licensr-certification/14RqmUgwJd6Rwej5vPVcN4uY9dFN)

## Проверка на Base mainnet

- До выпуска публичный API вернул `404 manifest_not_found` для нового тестового хеша.
- Выпуск вернул `201` с `manifestPublication: published`. Транзакция успешна
  в Base, chain ID 8453, блок `66239796` от `2026-12-05T02:38:54.000Z`.
  [Транзакция](https://basescan.org/tx/0x5eda9c424e013cb669dd346b0b43df44e94c3754ae891d38985c691ae6a3f9c9) · [Agent Certificate в EAS](https://base.easscan.org/attestation/view/0x9d41acf31e14b9e026613542b7fadec04c69351ed8e2581290dcef7f2aa58d92)
- Licensr и публичный Blob вернули `200`. Независимый расчёт Keccak-256
  по байтам каждого ответа дал `0x950f37d0895cc97618a4533694075a6823b1ea0ad8ded1ce82b81ee231cda59d`,
  равный `codeDigest` из записи EAS. [JSON Licensr](https://licensr-certification.vercel.app/manifests/0x950f37d0895cc97618a4533694075a6823b1ea0ad8ded1ce82b81ee231cda59d) · [JSON Blob](https://vzehvaibm9dp9ydm.public.blob.vercel-storage.com/manifests/0x950f37d0895cc97618a4533694075a6823b1ea0ad8ded1ce82b81ee231cda59d.json)
- Проверка сертификата вернула `status: valid` и `agent.manifestMatches: true`.
  [Результат проверки](https://licensr-certification.vercel.app/certificates/0x9d41acf31e14b9e026613542b7fadec04c69351ed8e2581290dcef7f2aa58d92/verify)

## Ограничения

Выпуск проверен с синтетическим манифестом и демо-ключами.
Повтор публикации после сбоя проверен локально. На Vercel проверены
доступность защищённого маршрута повтора и регистрация задания на 03:00 UTC.

## Откат

Предыдущая [сборка Vercel](https://licensr-certification-adeylare2-irvingovibes-projects.vercel.app) доступна для восстановления.
Публичный Blob, закрытые данные операции и записи EAS при откате сохраняются.

## Документация

[Контракт API](../architecture/contracts/certification-api.md#публикация-манифеста) ·
[Развёртывание](../architecture/deployment.md#хранение-манифестов-в-story-0005)
