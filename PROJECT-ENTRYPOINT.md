# LICENSR — карта проекта

Licensr аккредитует эмитентов, проводит аттестацию агентов по их методологиям и помогает выпускать проверяемые сертификаты.

Язык: Русский. Создан: 2026-12-04.
Репозиторий: [irvinGoVibe/LICENSR](https://github.com/irvinGoVibe/LICENSR).
Ветка по умолчанию: `main`.
Linear: не подключён.

Сначала [AGENTS.md](AGENTS.md). Карта маршрутизирует, не копирует правила. Структура: Project OS v3; метаданные: schema_version 2.

| Запрос | Читать |
|---|---|
| Что происходит | [STATE](internal/STATE.md) и подтверждающие источники |
| Что умеет продукт | [Product](internal/wiki/product/README.md), [Features](internal/wiki/product/features/README.md) |
| Как называются роли и термины | [Глоссарий Licensr](internal/wiki/product/glossary.md) |
| Как пользователь достигает цели | [Journeys](internal/wiki/product/journeys/README.md) и связанные Features |
| Общие компоненты и визуальные правила | [Design](internal/wiki/design/README.md) |
| Как изменить UI | [UI changes](internal/wiki/processes/ui-changes.md) |
| Как записывать требования и вопросы | [Documentation](internal/wiki/processes/documentation.md) |
| Повторяемая рабочая процедура | [Processes](internal/wiki/processes/README.md) |
| Как сверить спецификации с кодом | [Spec audit](internal/wiki/processes/spec-audit.md) |
| Что нужно изменить | [Stories](internal/wiki/stories/README.md), Feature и контракты |
| Почему решили так | [Decisions](internal/wiki/decisions/README.md) |
| Как реализовано | [Architecture](internal/wiki/architecture/README.md), код нужной ветки |
| Как проверить | [Testing](internal/wiki/processes/testing.md), [команды](internal/wiki/architecture/development.md), критерии Story |
| Что выпущено | [Releases](internal/wiki/releases/README.md), среда и evidence |
| История обсуждения | [Notes](internal/notes/README.md), ссылки на Granola |
| Куда направить интеграцию | [Registry](PROJECT-REGISTRY.md) |
| Поля и связи | [Knowledge model](internal/wiki/processes/knowledge-model.md) |
| Процесс разработки | [Lifecycle](internal/wiki/processes/process.md) |
| Hermes / Docsbook | [Knowledge sync](internal/wiki/processes/knowledge-sync.md) |
| Перенос стандарта | [Adoption](internal/wiki/processes/adoption.md) |

Coding agent читает документы своей ветки. Hermes сверяет ref/commit:
если Docsbook отстаёт или не знает нужную ветку — использует разрешённое чтение Git
либо сообщает ограничение. Ответ о production не выводится из default branch.
Машинный каталог: `python3 scripts/docs_check.py catalog`.
Идентичность документа между репозиториями: `repository + project + id`.

## Структура и артефакты

[Итоговая структура](internal/wiki/processes/documentation-structure.md) · [Артефакты и версии](internal/wiki/processes/artifacts.md).
