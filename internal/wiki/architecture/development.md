# Технический справочник разработки

Порядок выполнения работы — [Processes / Development](../processes/development.md).
Здесь хранятся проверенные стек, пути и команды, а не второй рабочий процесс.

На 4 декабря 2026 репозиторий содержит шаблон Project OS, документацию
и инструменты её проверки. Для модуля сертификации выбран стек: TypeScript,
Node.js, Hono, EAS SDK, сеть Base Sepolia, хостинг Vercel
([STORY-0001](../stories/story-0001-certification-module.md), [deployment](deployment.md)).
Код ещё не создан; команды ниже появятся вместе с ним.

| Область | Проверенное значение |
|---|---|
| Код приложения | Каталог приложения отсутствует; планируется `services/certification/` |
| Установка зависимостей | Не определена |
| Сборка приложения | Не настроена |
| Unit / integration tests приложения | Не обнаружены |
| Dev server | Не определён |
| Deployment / rollback | Описаны в [deployment](deployment.md), не настроены |

Проверки docs: `python3 scripts/docs_check.py check`.
Проверки scripts: `python3 -m unittest discover -s tests -v`.
Проектные команды и ограничения хранятся здесь, не копируются в CLAUDE.md.
