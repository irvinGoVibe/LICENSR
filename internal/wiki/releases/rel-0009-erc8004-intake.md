---
schema_version: 2
id: "REL-0009"
project: "licensr"
kind: "release"
title: "Карточка ERC-8004 первым шагом заявки Studio"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["internal/wiki/stories/story-0006-erc8004-agent-card.md", "internal/wiki/stories/story-0008-issuer-workspace-mvp/index.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "df842faa6f98c07dfb1974000f0d1b9f0034897c"
deployed_at: "2026-12-06T15:08:05Z"
feature_ids: ["FEAT-0005"]
story_ids: ["STORY-0006", "STORY-0008"]
evidence: ["https://vercel.com/irvingovibes-projects/licensr-site/13VTSgPKB2FonBJyzeaYZBnoGurz", "https://vercel.com/irvingovibes-projects/licensr-site/86a1ddPX4YDBUrYnuvF1u1i2oJm6", "https://licensr.evallens.io/studio/", "https://licensr.evallens.io/agents/8453/1234351", "https://8004scan.io/agents/base/1234351", "https://basescan.org/tx/0xaa3102d44a491cd307cf720b8befd254eb225ffcadc22147d09c5e6cd56109f7", "https://basescan.org/tx/0xd9baf7316f7cfc9598d12145b1616b607179c99bfeb9b8080cc2cbbb4f5a3402", "https://basescan.org/tx/0x9c8167a136f1b1089c4fcc8c09f5af4c7dc5e8cee6c8cd51c32e9707c2407804"]
related_ids: ["DOC-0005"]
---

# Карточка ERC-8004 первым шагом заявки Studio

В заявку на оценивание добавлены выпуск новой карточки ERC-8004 и проверка владения существующей. При отправке заявки кабинет повторно проверяет владельца в Base и передаёт Agent ID в Agent Inbox. [Требование](../stories/story-0008-issuer-workspace-mvp/index.md#заявка-сертификанта).

## Развёртывание

Первый Vercel-деплой `dpl_86a1ddPX4YDBUrYnuvF1u1i2oJm6` собран поверх `dce389a36ed58f46668a7900752c41b547ed8378`. После проверки выпуска автоматический релиз ENS из GitHub обновил публичный домен. Маршруты ERC-8004 повторно развернули на базе этой версии ENS. Поле `commit` указывает базовый снимок итогового деплоя `dpl_13VTSgPKB2FonBJyzeaYZBnoGurz`. SHA-256 описи двух изменённых файлов API `ebb4120ae6eb876a9a6114393c8f101836f86dcbc5e145e2078a188d74a9a970`. [Первоначальный деплой](https://vercel.com/irvingovibes-projects/licensr-site/86a1ddPX4YDBUrYnuvF1u1i2oJm6) · [Итоговый деплой](https://vercel.com/irvingovibes-projects/licensr-site/13VTSgPKB2FonBJyzeaYZBnoGurz).

Кабинет и статическая сборка Studio активированы на VPS в `15:02:55 UTC` из архива `erc8004-intake-31e68059d73c` в `/srv/licensr/releases/`. Основа пакета Studio и кабинета — `dce389a`. SHA-256 архива `31e68059d73c12fab99c85b32d9824afc7f66f4d4d75234fdcc6b1850226b6dd`. Миграцию проверили на копии базы. После старта сервиса рабочая схема содержала `agent_card_intake` и `agent_submission.agent_id`. Ответ каталога совпал побайтно. Публичный `index.html` совпал с активным файлом, SHA-256 `3baf499de0b3fa683a4f360296525289bbef66159da6a126263da52c9e65132a`. [Studio](https://licensr.evallens.io/studio/).

## Проверка на Base mainnet

Публичный API вернул `201` для одной тестовой карточки **LICENSR Base Registration Test**, token ID `1234351`. Через RPC Base независимо прочитаны `ownerOf`, `balanceOf`, `tokenURI` и квитанции. Владелец `0x9DA90349BaA9409512B7Ba2BFf11493Bc30D2D19` совпадает с адресом, подписавшим выпуск. Баланс этого адреса в реестре равен одной карточке. Публичный профиль вернул `self_declared`, а 8004scan показал имя карточки. [Профиль LICENSR](https://licensr.evallens.io/agents/8453/1234351) · [8004scan](https://8004scan.io/agents/base/1234351).

| Операция | Блок Base | Доказательство |
| --- | --- | --- |
| Регистрация | `66895158` | [Registered](https://basescan.org/tx/0xaa3102d44a491cd307cf720b8befd254eb225ffcadc22147d09c5e6cd56109f7) |
| Запись метаданных | `66895179` | [URIUpdated](https://basescan.org/tx/0xd9baf7316f7cfc9598d12145b1616b607179c99bfeb9b8080cc2cbbb4f5a3402) |
| Передача кошельку владельца | `66895200` | [Transfer](https://basescan.org/tx/0x9c8167a136f1b1089c4fcc8c09f5af4c7dc5e8cee6c8cd51c32e9707c2407804) |

Расход на исполнение и публикацию данных, рассчитанный из трёх квитанций, составил `0.000004824669166942 ETH` со спонсорского кошелька LICENSR `0x05C15EA07dEf6a37C327A5a0C66CaE62FC376Cc0`.

В рабочем кабинете отсутствовал Master Certificate с открытой заявкой. Выпуск проверен через production API. Прохождение формы и получение записи в Agent Inbox подтверждены локально. [Локальная проверка](../stories/story-0008-issuer-workspace-mvp/index.md#заявка-сертификанта).

## Откат и история исходников

Предыдущий Vercel-деплой с изменениями ENS имеет ID `dpl_YExeZuB4YjFDMqsMgYseLBXLvfXu`. На VPS сохранены `previous-backend`, `previous-studio` и снимок `production-before.sqlite` рядом с архивом. При штатном откате приложения добавленные поля SQLite совместимы с предыдущей версией. Первоначальный выпуск использовал ручную сборку. Исходники маршрутов заявки и карточки включены в `main` вместе с этой записью, чтобы Git-деплои собирали их из репозитория.
