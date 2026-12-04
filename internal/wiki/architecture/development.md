# Технический справочник разработки

Порядок выполнения работы — [Processes / Development](../processes/development.md).
Здесь хранятся проверенные стек, пути и команды, а не второй рабочий процесс.

Модуль сертификации ([STORY-0001](../stories/story-0001-certification-module.md)) реализован
в `services/certification/`: TypeScript, Node.js 22 LTS, npm, Hono, EAS SDK, сеть Base mainnet,
хостинг Vercel Functions ([deployment](deployment.md)). Состояние: код и локальные тесты есть,
схемы зарегистрированы в Base mainnet ([eas-schemas](contracts/eas-schemas.md)), сервис и демо-страница
`/stand` развёрнуты на https://licensr-certification.vercel.app.

Команды выполняются из `services/certification/`.

| Область | Проверенное значение |
|---|---|
| Код приложения | `services/certification/` ([README](../../../services/certification/README.md)) |
| Установка зависимостей | `npm install` (Node.js ≥ 22) |
| Сборка приложения | Отдельной сборки нет; проверка типов `npm run typecheck` |
| Unit / integration tests приложения | `npm test` (vitest, без сети: EAS заменён фейком в памяти) |
| Dev server | `cp .env.example .env`, заполнить, `npm run dev` → `http://localhost:3000` |
| Регистрация схем EAS | `npm run register-schemas` (нужен ключ Licensr с ETH на Base); `-- --dry-run` печатает UID без сети |
| Скрипт эмитента | `npm run issuer -- master|agent <fields.json>`, `npm run issuer -- revoke <uid> master|agent` |
| Сквозной тест Base mainnet | `npm run e2e` (нужны `.env` с ключом Licensr с ETH на Base и UID схем; записи настоящие) |
| Deployment / rollback | `vercel deploy --prod` из `services/certification/`; подробности в [deployment](deployment.md) |

Ограничение: ESM-сборка EAS SDK 2.10 не грузится в чистом Node ESM (именованный импорт из lodash),
поэтому SDK подключается через CommonJS-сборку в `src/sdk.ts`.

Проверки docs: `python3 scripts/docs_check.py check`.
Проверки scripts: `python3 -m unittest discover -s tests -v`.
Проектные команды и ограничения хранятся здесь, не копируются в CLAUDE.md.
