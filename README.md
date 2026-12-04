# Project OS v3

Шаблон внутренней документации и повторяемой работы над продуктом.
Git хранит оригиналы; интерфейсы поиска и внешние интеграции подключаются отдельно.
Редакция стандарта — v3, формат метаданных сохраняет `schema_version: 2`.

## Начать

- Человеку: [Home](Home.md).
- Агенту: [AGENTS](AGENTS.md) → [карта чтения](PROJECT-ENTRYPOINT.md).
- Структура и процедуры: [Wiki](internal/wiki/index.md), [Processes](internal/wiki/processes/README.md).
- Новый или существующий проект: [Adoption](internal/wiki/processes/adoption.md).
- Изменения: [CHANGELOG](CHANGELOG.md).

## Структура

```text
AGENTS.md / PROJECT-ENTRYPOINT.md  правила и карта чтения
PROJECT-REGISTRY.md               подтверждённые внешние маршруты
internal/
  STATE.md                       производная сводка с источниками
  notes/                         daily, ideas, research, attachments, done
  wiki/
    product/                     overview, glossary, features, journeys
    design/                      foundations, components, patterns
    architecture/                устройство, контракты, технический справочник
    stories/                     конкретные изменения и критерии
    decisions/                   продуктовые решения и ADR
    releases/                    версия, среда и доказательства выпуска
    processes/                   процедуры разработки, проверки и эксплуатации
public/                          только отдельно подготовленная клиентская документация
scripts/                         проверка, каталог и безопасное внедрение
tests/                           проверки инструментов
```

Один оригинал на правило. Feature описывает поведение, Journey связывает шаги,
Design — общие компоненты и взаимодействия, Architecture — устройство,
Processes — порядок работы. Структура заполняется по потребности, без выдуманных
Features, владельцев, backlog или release evidence. Обзор продукта оставлен draft.

## Что взято из Genter

Атомарные требования с ID, Given/When/Then, ссылки тестов на правила, открытые
вопросы рядом с темой, связь с кодом, двусторонний аудит и учёт потерь при переносе.
Точный формат и границы — [Documentation](internal/wiki/processes/documentation.md).
Модель согласования, реализации, среды и проверенного выпуска сохранена.

## Проверки

Python 3.10+, без дополнительных пакетов:

```sh
python3 scripts/docs_check.py check --template
python3 -m unittest discover -s tests -v
python3 scripts/docs_check.py catalog
```

В заполненном проекте check запускается без `--template`.
CI выбирает режим по незаполненному PROJECT_SLUG в registry.
Структурная проверка не подтверждает фактическое содержание.
Индексы вопросов, проверка отдельных ID требований и отчёт покрытия тестами
пока не реализованы: V3 фиксирует их формат для следующего этапа.

## Внедрение

Manifest содержит `standard_version: 3`; конфликты adoption попадают в
`.project-os/proposals/v3/`. Существующие файлы и проектные правила не перезаписываются.
Сохранены 16 совместимых placeholders bootstrap fill. При переходе с v2
следуй [Adoption](internal/wiki/processes/adoption.md), включая сопоставление старых путей.
Настройки Obsidian не мигрируют автоматически. Шаблон не подключает сервисы,
не публикует public/ и не изменяет инфраструктуру.
