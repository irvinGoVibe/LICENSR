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
| Unit / integration tests приложения | `npm test` (vitest, без сети: EAS и ERC-8004 заменены фейками в памяти) |
| Dev server | `cp .env.example .env`, заполнить, `npm run dev` → `http://localhost:3000` |
| Регистрация схем EAS | `npm run register-schemas` (нужен ключ Licensr с ETH на Base); `-- --dry-run` печатает UID без сети |
| Скрипт эмитента | `npm run issuer -- master|agent <fields.json>`, `npm run issuer -- revoke <uid> master|agent` |
| Согласие держателя | `HOLDER_PRIVATE_KEY=… npm run issuer -- consent <fields.json> <issuerAddress>` подписывает выпуск и публичность JSON этой версии и печатает поля для `fields.json` агента |
| Профиль манифеста и генератор | [Команды эмитента и владельца](../../../services/certification/README.md#manifest-setup) |
| Сквозной тест Base mainnet | `npm run e2e` (схемы, ключ Licensr с ETH на Base, закрытый и публичный Blob; создаёт записи и публичный тестовый JSON) |
| Независимый пересчёт квитанций | `npm run verify-receipts [-- --certificate-uid <uid>]`; только чтение EAS Base mainnet и `dataUri` (RPC должен отвечать chain ID `8453`). Env: `LICENSR_ATTESTER`, `SCHEMA_UID_RECEIPT_BATCH`, `SCHEMA_UID_CERTIFICATE_STATS`, `SCHEMA_UID_ISSUER_STATS`, `SCHEMA_UID_AGENT`, `SCHEMA_UID_MASTER`; необязательно `RECEIPT_ACCEPTORS`, `RPC_URL`, `EAS_ADDRESS`, `EAS_GRAPHQL_URL`. Печатает JSON, при `fail` код выхода 1. В сети не запускался |
| Замер газа квитанций | `npm run gas-receipts -- --mainnet --out <новый файл> --gas-price-gwei <n> --eth-usd <n>`; необязательно `--k`, `--k-day`, `--receipts-per-certificate`, `--data-uri`. Отправляет транзакции в Base mainnet за реальный ETH: без `--mainnet` отказ до чтения ключа и RPC, с ним — предупреждение. Суточная стоимость для бюджета $2 = execution gas по `--gas-price-gwei` + L1 data fee (`l1Fee` из квитанций замера), оба в USD по `--eth-usd`. Env: `GAS_BENCH_PRIVATE_KEY` (отдельный ключ с ETH; адрес не равен `LICENSR_ATTESTER`, если он задан) и три `SCHEMA_UID_*` квитанций; необязательно `RPC_URL`, `EAS_ADDRESS`. В сети не запускался |
| Песочница проверки трат агента | `services/agent-check/` (Bun): `bun test`, `bun run licensr master|agent …` готовит критерии и отчёт для `issuer` ([README](../../../services/agent-check/README.md#licensr-от-вердикта-к-сертификату)) |
| Привратник акцептора (пилот) | `services/acceptor-gate/` (Bun): `bun test`, `bun run typecheck`, `bun run demo` ([README](../../../services/acceptor-gate/README.md)) |
| Deployment / rollback | `vercel deploy --prod` из `services/certification/`; подробности в [deployment](deployment.md) |

Пример `fields.json` для `agent` (STORY-0002: `manifest` вместо `codeDigest`; `report.codeDigest` —
результат `manifestDigest(manifest)` из `src/manifest.ts`):

```json
{
  "masterCertificateUid": "0x…", "agentId": "eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432:123", "presentationKey": "0x…", "expiresAt": 0,
  "manifest": {
    "model": { "provider": "anthropic", "snapshot": "claude-sonnet-5-5-20261101" },
    "systemPromptHash": "0x…", "orchestrationHash": "0x…",
    "tools": [ { "name": "search", "version": "1.2.0" } ], "knowledge": [], "config": {}, "permissions": []
  },
  "report": { "assessmentId": "…", "assessmentVersion": "…", "agentId": "eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432:123", "codeDigest": "0x…", "outcome": "passed" },
  "results": { "security": 8 },
  "holderSignature": { "v": 27, "r": "0x…", "s": "0x…" }, "holderDeadline": 0
}
```

Для локальной реализации [STORY-0006](../stories/story-0006-erc8004-agent-card.md) подставьте ID
существующей регистрации, которой владеет `presentationKey`. Сквозной сценарий `npm run e2e`
сам выпускает карточку на свежий ключ и проверяет записи репутации.

Ограничение: ESM-сборка EAS SDK 2.10 не грузится в чистом Node ESM (именованный импорт из lodash),
поэтому SDK подключается через CommonJS-сборку в `src/sdk.ts`.

## Модуль финансовых ограничений

[STORY-0003](../stories/story-0003-spend-guard-module.md) использует Bloxchain Account и SpendGuard.
Контракт собирается из `contracts/` командами `forge build` и `forge test --offline`.
Компилятор Solidity 0.8.30 должен быть установлен до запуска тестов без сети.

Код TypeScript проверяется из `modules/spend-guard/` через `npm ci`, `npm run typecheck`
и `npm test`. Локальный сквозной сценарий работает в Anvil на форке Base с одноразовыми
ключами. Команды запуска и необходимые настройки описаны в README модуля.

Проверки docs: `python3 scripts/docs_check.py check`.
Проверки scripts: `python3 -m unittest discover -s tests -v`.
Проектные команды и ограничения хранятся здесь, не копируются в CLAUDE.md.
