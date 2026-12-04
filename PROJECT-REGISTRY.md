---
schema_version: 2
kind: "registry"
project: "licensr"
repository: "https://github.com/irvinGoVibe/LICENSR"
default_branch: "main"
docsbook_workspace: null
docsbook_read_ref: null
docsbook_write_mode: "unverified"
docsbook_visibility: "private"
linear_workspace_id: null
linear_team_ids: []
linear_project_id: "—"
telegram_chat_id: null
approver_ids: []
timezone: null
automation_policy_ref: null
---

# Реестр интеграций

Только подтверждённые значения. `null`, пустой список и `—` — не настроено.
Имена команд для сверки: — / —;
имена не заменяют IDs. Неизвестный маршрут остаётся unrouted.

Docsbook должен читать нужный repository/ref, сохранять права доступа и показывать
commit либо явно сообщать, что версия неизвестна. Write mode устанавливается
после проверки branch/PR, diff и контроля конкурентных изменений.

Автоматические записи задаёт согласованная policy: пути, типы операций, ветка,
approvers, аудит и способ остановки. Этот файл не включает интеграции
и не выдаёт права сам по себе. Секретов здесь нет.
