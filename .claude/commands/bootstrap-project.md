---
description: "Создать контейнер проекта из шаблона"
argument-hint: "[контекст или путь]"
---

# /bootstrap-project

Сначала AGENTS.md и PROJECT-ENTRYPOINT.md. Разрешение пользователя в текущей
сессии сохраняется; повторное подтверждение уже разрешённого действия не нужно.

Прочитай internal/wiki/processes/adoption.md. Для нового проекта используй существующий project-bootstrap skill, если доступен: preflight, конкретный план, разрешение внешних действий. После clone совместимый fill заменяет 16 placeholders. Для существующего проекта используй scripts/adopt_project_os.py: dry-run, затем --apply только по запросу. Старый global overlay v1 неполон для v3. Не генерируй продуктовые требования, не меняй текущие проекты и не регистрируй Obsidian без запроса.
