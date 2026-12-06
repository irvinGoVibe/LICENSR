---
schema_version: 2
id: "REL-0003"
project: "licensr"
kind: "release"
title: "Кабинет эмитента и Студия на живом сервере: шаблон Bloxchain, квота эмитента, вход через Privy, витрина методик"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["internal/wiki/stories/story-0008-issuer-workspace-mvp/index.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "a65feaded82a53f4369195283dc2d55021225bdc"
deployed_at: "2026-12-06T05:40:05+00:00"
feature_ids: []
story_ids: ["STORY-0008", "STORY-0012"]
evidence: ["https://licensr-149-28-149-116.sslip.io/health", "https://licensr-149-28-149-116.sslip.io/public/methodologies", "https://licensr-149-28-149-116.sslip.io/studio/", "https://licensr.evallens.io/methodologies", "https://github.com/irvinGoVibe/LICENSR/pull/61", "https://github.com/irvinGoVibe/LICENSR/pull/66", "https://github.com/irvinGoVibe/LICENSR/pull/69", "https://github.com/irvinGoVibe/LICENSR/pull/70"]
related_ids: []
---

# Кабинет эмитента и Студия на живом сервере

## Содержание

На сервер кабинета выложен `main` на коммите `a65fead`. В него входят:

- шаблон методики Bloxchain: сценарий `onchain` со SpendGuard, требования 1, 2 и 3 сопоставлены с R1, R2a и R3 ([PR #66](https://github.com/irvinGoVibe/LICENSR/pull/66));
- квота 20 клеток стенда на эмитента по всем его методикам и не больше трёх методик (409 `project_limit`) ([PR #66](https://github.com/irvinGoVibe/LICENSR/pull/66));
- свой экран входа в Студии: Privy (почта, Google, встроенный EOA), MetaMask по QR через WalletConnect и кошельки браузера через EIP-6963 ([PR #61](https://github.com/irvinGoVibe/LICENSR/pull/61));
- витрина методик: вкладка «Витрина» в Студии, публичный API кабинета и страница сайта `/methodologies` ([PR #69](https://github.com/irvinGoVibe/LICENSR/pull/69), [PR #70](https://github.com/irvinGoVibe/LICENSR/pull/70)), требования [methodology-listing] и [public-catalog] в [STORY-0008](../stories/story-0008-issuer-workspace-mvp/index.md#витрина-методик).

## Развёртывание

Сервер `149.28.149.116`, сервис `licensr-workspace` (systemd, Bun 1.4.4), код в `/srv/licensr/app`, статика Студии в `/srv/licensr/studio`, Caddy без изменений: неизвестные пути уже уходят в кабинет, поэтому `/public/*` доступен без новой строки. Код взят `git archive` с `a65fead`, зависимости поставлены `bun install --frozen-lockfile --production`, Студия собрана `STATIC_EXPORT=1 next build`. Сервис перезапущен в 2026-12-06T05:40:05Z.

В окружение кабинета добавлены `ONCHAIN_BACKEND=simulator` (анвила и foundry на сервере нет, транзакции не отправляются) и `SITE_URL=https://licensr.evallens.io`.

## Проверка доступности

Проверено снаружи после перезапуска, 06.12.2026:

| Проверка | Результат |
|---|---|
| `GET /health` | pass, 200 |
| `GET /public/methodologies` | pass, 200, `{"items":[]}` |
| `OPTIONS /public/methodologies` | pass, 204, `Access-Control-Allow-Origin: *`, `GET, OPTIONS` |
| `/studio/` в браузере | pass, экран «Войдите кошельком эмитента» с тремя шагами |
| `/studio/demo/`, `/admin`, `/admin/accreditation`, `/login` | pass, 200 |
| `/studio/projects` без сессии | pass, 401 |
| `https://licensr.evallens.io/methodologies` | pass, страница читает живой API, пустое состояние |
| Одобрение заявки и аккредитация на живом сервере | not_run: `ADMIN_ADDRESSES` и `ADMIN_TOKEN` пусты |
| Вход по почте, QR с телефона, подпись Master через Privy | not_run: нужен человек с телефоном и аккредитация |

До выкладки на локальном стенде с этим же кодом прошли сквозные прогоны: Студия и шаблон Bloxchain 6 из 6, витрина 6 из 6. Тесты: issuer-workspace 114 pass, agent-check 213 pass и 24 skip.

## Ограничения

- `ADMIN_ADDRESSES` пуст: заявки эмитентов некому одобрять. Адреса даёт владелец.
- `ADMIN_TOKEN` сервиса сертификации не задан: одобрение пакета не записывает аккредитацию, выпуск Master Certificate на сервере закрыт. Ключ даёт Влад.
- `onchain` работает на симуляторе: решения SpendGuard те же, хешей транзакций нет.
- Пять принятых ограничений входа описаны в `services/studio-web/SCOPE.md`.

## Rollback

В `/srv/licensr` лежат копии с меткой `20261206T053955Z`: `app.bak-…`, `studio.bak-…`, `data.bak-…`, `workspace.env.bak-…`. Откат: остановить `licensr-workspace`, вернуть эти каталоги и файл на место, запустить сервис.

## Влияние на документацию

- [STORY-0008](../stories/story-0008-issuer-workspace-mvp/index.md): добавлены [methodology-listing], [public-catalog] и [ac-listing].
- [STORY-0012](../stories/story-0012-admin-workspace/index.md): страницы администратора на сервере есть, ждут `ADMIN_ADDRESSES` и `ADMIN_TOKEN`.
