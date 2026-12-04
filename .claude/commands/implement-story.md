---
description: "Реализовать Story и проверить результат"
argument-hint: "[контекст или путь]"
---

# /implement-story

Сначала AGENTS.md и PROJECT-ENTRYPOINT.md. Разрешение пользователя в текущей
сессии сохраняется; повторное подтверждение уже разрешённого действия не нужно.

Прочитай internal/wiki/processes/agent-workflow.md и Story из $ARGUMENTS. Проверь согласованный scope, Features, контракты и рабочую ветку. Plan → code + docs → applicable checks → fix → report выполняются без новых разрешений внутри поручения. Новые требования согласовать отдельно. Делегирование необязательно и требует разрешения. Не делать автоматически commit/push/merge/deploy/Linear transitions.

Маршрут V3: internal/wiki/processes/README.md. Требования и вопросы —
internal/wiki/processes/documentation.md; UI — internal/wiki/design/README.md
и internal/wiki/processes/ui-changes.md; проверки — internal/wiki/processes/testing.md.
