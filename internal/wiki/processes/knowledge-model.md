# Модель знаний — Project OS v3

Редакция структуры v3 сохраняет `schema_version: 2` и существующие IDs.
Design — самостоятельный раздел; его содержательные документы имеют kind reference.
Формат требований и вопросов: [Documentation](documentation.md).

[Карта](../../../PROJECT-ENTRYPOINT.md) · [Процесс](process.md)

## Владение данными

Git — оригинал документации. Docsbook читает/изменяет именно Git и хранит
производный поисковый индекс. Linear — источник текущего исполнения; Granola —
оригинал разговора. Внешние IDs и ссылки хранятся в Git, секреты и runtime queue — нет.

| Сущность | Каталог | Назначение |
|---|---|---|
| Note | internal/notes/ | Наблюдение/источник, не принятое требование |
| Feature | internal/wiki/product/features/ | Долгоживущая возможность и текущее поведение |
| Journey | internal/wiki/product/journeys/ | Сценарий через несколько Features |
| Story | internal/wiki/stories/ | Изменение поведения с критериями |
| Decision / ADR | internal/wiki/decisions/ | Выбор, альтернативы, последствия |
| Release | internal/wiki/releases/ | Версия, среда и evidence |
| Reference | internal/wiki/product/, internal/wiki/design/ или internal/wiki/architecture/ | Точный справочник, дизайн-правило или объяснение |
| STATE | internal/STATE.md | Восстанавливаемая сводка с источниками |

Реальные сущности имеют frontmatter; README, индексы, инструкции и шаблоны —
служебные страницы. Их не выдавать за факты о продукте.

## Формат для людей и машин

Markdown UTF-8, один вопрос на документ, осмысленные заголовки.
Ссылки — относительный Markdown; не короткие неоднозначные Obsidian wikilinks.
Оригинальные файлы не надо дробить по размеру embedding chunks.

Метаданные — ограниченный совместимый поднабор YAML:
каждое поле на одной строке, значения — JSON (строки в двойных кавычках,
списки в квадратных, null, числа). Без вложенных блоков, anchors и многострочных
значений. Это позволяет проверять схему Python stdlib без стороннего YAML-parser.
Текстовое содержание пишется в Markdown ниже.

Обязательные поля сущности:
`schema_version: 2`, `id`, `project`, `kind`, `title`, `status`,
`authored_by`, `owner`, `updated_at`, `verified_at`, `sources`.
Неизвестное значение — null / пустой список, не выдуманный ответ.

- ID не меняется с названием/путём. Внешняя идентичность = repo + project + id.
- Prefix: FEAT, STORY, DEC, ADR, REL, NOTE, JOURNEY, DOC.
- Внутри репозитория ID уникален. Новый номер проверяется перед записью и в CI.
- `owner` — подтверждённый ответственный; null допустим в draft.
- `sources` — ссылки на Git-файлы (от корня) или URL; не голые названия.
- `related_ids` — ссылки на сущности, не повторное содержание.
- `updated_at` — дата изменения; `verified_at` — дата фактической сверки.
  Обычная редактура не обновляет verified_at.
- Даты YYYY-MM-DD; точный timestamp события в ISO 8601 с timezone.
- Git хранит версии. Ручной version x.y каждого файла больше не обязателен.
- `authored_by`: human / agent / import / mixed.
- `status`: draft / review / approved / deprecated / archived.
  Это статус содержания, не реализации и не автоматической генерации.
- Approved требует owner, непустые sources, approved_by и approval_ref.
  Проверка формы evidence не доказывает одобрение: исполнитель сверяет сам источник.
- Одобрение относится к конкретному diff/revision. Новый существенный diff — draft
  до review. Старое evidence не переносится как одобрение новой редакции.
- `generated` и `locked` — legacy, порядок перехода в [Adoption](adoption.md).

## Типовые поля

Feature: `lifecycle` (proposed/active/deprecated/retired),
`availability` (unknown/unreleased/beta/released/disabled),
`environment`, `release_ids`, `aliases`.
Для beta/released нужны verified_at и хотя бы один verified release той же среды.
В одной Feature можно описать разные среды в таблице тела; поле environment
задаёт среду, которой соответствует summary availability. Не смешивай их.

Story: `feature_ids`, `primary_feature`, `feature_exemption`,
`delivery_status` (backlog/in_progress/in_review/done/cancelled),
`linear_issues`, `execution_synced_at`, `release_ids`.
primary_feature обязана входить в feature_ids. Maintenance без Feature требует
объяснения exemption. Один источник many-to-many — поля Story. Обратная
выдача вычисляется; Feature не содержит вручную поддерживаемый stories список.
Не путать story (требования) с конкретной issue (исполнение/спринт).

Decision/ADR: `decision_state` (proposed/accepted/rejected/superseded),
`feature_ids`, `supersedes`. Accepted требует approved.
Новый accepted документ может supersede только decision/ADR; циклы запрещены.
Статус superseded старого и ссылка нового обновляются одним изменением.
Заменённое решение не выдаётся как действующее, но доступно для истории.

Release: `release_state` (planned/deployed/verified/rolled_back),
`environment`, `commit`, `deployed_at`, `feature_ids`, `story_ids`, `evidence`.
Verified требует commit, среды, даты и evidence; факт проверяет человек/интеграция.
Не надо одобрять новый продуктовый смысл ради автоматической записи факта деплоя.

Note: `source_system`, `source_id`, `source_url`, `source_revision`,
`occurred_at`, `feature_ids`. Один source_id может иметь несколько версий;
повтор того же source_id+source_revision не создаёт новый документ.

## Ссылки и поиск

Внешние repo-связи задаются URL, не локальными ID чужого репозитория.
Применяй права доступа до поиска и перед ответом; public docs не включают private Notes.
По умолчанию ответы о текущем продукте опираются на approved документы нужной
среды; draft/Notes допускаются только с явным обозначением статуса.
Задача про будущее намеренно читает draft Story.

## Требования и связи с реализацией

ID документа сохраняет существующий формат. Полный ID правила — `<doc-id>/<short-id>`;
правило и пример приёмки имеют разные short IDs. Формат описан в [Documentation](documentation.md).
Необязательный `code_refs` — список строк в JSON-форме: пути внутри repo либо URL
к другому repo/версии. Структурный validator пока не проверяет эти пути и ID правил.
Новые блоки не меняют смысл status, availability, delivery_status или release_state.

## Пакеты и артефакты

[Структура](documentation-structure.md) задаёт папку Story с index.md и при необходимости
вспомогательными reference-документами (уникальные DOC IDs, related_ids).
Существующие плоские сущности остаются допустимы. [Артефакты](artifacts.md) имеют
собственные ID внутри реестра; это не новые kind или schema_version. Автоматическая
проверка artifact IDs/revisions и preview пока не реализована.
