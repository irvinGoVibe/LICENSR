---
schema_version: 2
id: "STORY-0009"
project: "licensr"
kind: "story"
title: "Строгий протокол входных данных: карточка агента и отчёт ассессмента"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/architecture/contracts/certification-api.md"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003", "FEAT-0005"]
primary_feature: "FEAT-0003"
feature_exemption: null
delivery_status: "in_progress"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0001", "STORY-0006", "STORY-0007", "DOC-0005"]
---

# Строгий протокол входных данных: карточка агента и отчёт ассессмента

## Цель и основание
Данные о агенте попадают в Licensr двумя путями: карточку присылает агент, отчёт по
итогам ассессмента присылает эмитент. Задача от владельца (сессия 05.12.2026): описать,
какие поля мы принимаем, и не пропускать из ассессмента лишние данные.

## Сейчас → требуется
- Карточка: обязательные поля проверялись, но любые другие поля карточки и сервисов
  уходили в `tokenURI` ERC-8004 без изменений. Требуется: только поля протокола v1,
  лимиты длины, endpoint и image только `https`.
- Отчёт: проверялись пять полей, остальное — произвольный JSON, который попадал в
  `reportHash`. Оценки `results` передавались отдельно и с отчётом не сверялись.
  Требуется: только поля протокола v1, `results` обязателен в отчёте, и в сертификат
  пишутся ровно оценки из отчёта.

Протокол — раздел [«Входные данные»](../architecture/contracts/certification-api.md#входные-данные)
контракта API; это единственный оригинал списка полей.

## Scope
In: `POST /agent-cards`, `POST /agent-certificates`, стенд, e2e-скрипт, тесты, контракт.
Out: глубокая проверка формы `spend` (принадлежит контракту модуля), версия протокола в самом JSON.

## Критерии приёмки
- [x] **[ac-card-strict]** Дано, что в карточке есть неизвестное поле, endpoint не `https`
  или превышен лимит. Когда агент вызывает `POST /agent-cards`, ответ `400 card_invalid`, транзакций нет.
- [x] **[ac-report-strict]** Дано, что в отчёте есть неизвестное поле, нет `results`,
  `outcome` вне списка или `codeDigest` не `bytes32`. Когда эмитент запрашивает выпуск,
  ответ `400 report_invalid`, транзакций нет.
- [x] **[ac-results-from-report]** Дано, что `results` запроса отличается от `report.results`.
  Когда эмитент запрашивает выпуск, ответ `422 report_mismatch`, транзакций нет.

## Техническое влияние
- `src/report.ts` — `reportError`; `src/erc8004.ts` — `agentCardError`; `src/api.ts` — вызовы и сверка `results`.
- `Report` в `src/requests.ts` больше не допускает произвольных полей и содержит `results`.
- Стенд подставляет `report.results` из `results`, если страница их не передала.
- Совместимость: интеграции, которые слали отчёт без `results` или с дополнительными
  полями, получат `400 report_invalid`. Уже выданные сертификаты не затронуты.

## Влияние на документацию
Контракт API: раздел «Входные данные», таблица ошибок (`report_invalid`), разделы
`POST /agent-cards` и `POST /agent-certificates`.

## Проверка
| AC | Результат | Evidence |
|---|---|---|
| STORY-0009/ac-card-strict | pass (unit) | `services/certification/test/api.test.ts`, `npm test` 05.12.2026 |
| STORY-0009/ac-report-strict | pass (unit) | там же |
| STORY-0009/ac-results-from-report | pass (unit) | там же |

Проверка на staging и пользовательский E2E не выполнялись.

## Выпуск и откат
Не выпущено. Откат — revert изменения; данных и миграций нет.

## Открытые вопросы
Нет блокирующих.
