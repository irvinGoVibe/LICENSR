---
schema_version: 2
id: "REL-0005"
project: "licensr"
kind: "release"
title: "Контрольные прогоны и отчёты в Studio"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["services/studio-web/SCOPE.md", "services/issuer-workspace/README.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "9d24e7c9e33baf980b29c7220a52318f4629bb89"
deployed_at: "2026-12-06T13:35:31Z"
feature_ids: ["FEAT-0001"]
story_ids: ["STORY-0008"]
evidence: ["https://licensr.evallens.io/studio/", "https://licensr.evallens.io/studio/projects/workflows/x402/control-run", "https://licensr.evallens.io/studio/projects/workflows/bloxchain/control-run"]
related_ids: []
---

# Контрольные прогоны и отчёты в Studio

В Workflows доступны запуск `agent-check` и скачивание последнего отчёта для x402 Spending Check и SpendGuard on Bloxchain. Для кабинета с проектом «2222» включён демонстрационный доступ к контрольным прогонам. Он работает после входа с тем же кошельком. Статус заявки эмитента остался `draft`.

## Развёртывание

Поле `commit` указывает базу рабочего дерева. Точные выпущенные файлы зафиксированы в описях двух архивов на VPS. Начальное обновление API `workflow-controls-61dc571c110f`, SHA-256 `61dc571c110f2f28efe94b966fe8888e9ef019f38f27d97f26d8c6b30a7fbdb6`, добавило таблицу результатов. Архив `workflow-demo-ec641687abee`, SHA-256 `ec641687abee674e529f2e262884430f39340b62330f047c46b250f0c582aa7a`, содержит обновление API доступа и статическую сборку. SHA-256 публичного `index.html` совпал с активным файлом `bef68abd4c3f64f8fa86b0c8ff8dc1d361ed3f8d35ad8a8b5df4feed1fbeb4c9`.

## Проверка

Публичный адрес Studio отдал новый JavaScript. Оба API отчётов вернули `401` без сессии. На VPS обработчик запуска и выдачи JSON проверен для кошелька кабинета с проектом «2222» с действующей конфигурацией и рабочей SQLite. Результаты сохранились в этом аккаунте. Чтение из другого аккаунта вернуло `null`.

| Проверка | Результат | ID отчёта |
| --- | --- | --- |
| x402 `test1` и `test2` | 4 из 4 совпали, включая `wrong_amount` | `93fd684a-760f-4bab-bb57-186709019cbe` |
| SpendGuard `onchain` в симуляторе | 2 из 2 совпали, включая `over_budget` | `ad3551c2-9b05-4fe0-b72e-9bad91f9f671` |

Проверка велась на сервере. Вход владельца и запуск кнопкой из его браузерной сессии не проверялись. Проверки используют учебные платежи.

## Откат

В каталоге второго выпуска сохранены предыдущая статика и файлы API. При откате убрать дополнительную настройку `WORKFLOW_CONTROL_ISSUERS`, восстановить эти файлы и перезапустить кабинет. Таблица контрольных отчётов добавляется отдельно, при откате приложения данные сохраняются.
