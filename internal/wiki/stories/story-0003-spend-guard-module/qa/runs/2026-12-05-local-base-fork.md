---
schema_version: 2
id: "DOC-0011"
project: "licensr"
kind: "reference"
title: "Локальная приёмка STORY-0003 на форке Base"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: "2026-12-05"
sources: ["internal/wiki/stories/story-0003-spend-guard-module.md", "internal/wiki/architecture/contracts/spend-module.md"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0002", "FEAT-0003"]
related_ids: ["STORY-0003", "DOC-0010"]
---

# Локальная приёмка STORY-0003 на форке Base

Независимая QA от 5 декабря 2026, часовой пояс Asia/Ho_Chi_Minh.
Результат в локальном объёме — **PASS**. Кандидат — Git-дерево
`76bb6bf7be2ff0e8d2956864ba58397ec40c5c4d`, база `b5403d33b51502a4818c34697d05ef918a951400`.
QA сверила дерево до и после испытаний. Исполнитель — отдельный Claude в Orca,
задача `task_0092733c2e80`. Транзакции выполнялись в Anvil с временными ключами.

| Проверка | Итог | Доказательство |
| --- | --- | --- |
| `ac-setup` | pass | Официальная фабрика создаёт один Account. Повторная или параллельная настройка не пополняет его повторно. Роль агента ограничена. |
| `ac-allowed-payment`, `ac-wrong-payee`, `ac-over-limit`, `ac-over-budget` | pass | Живой локальный HTTP, пять успешных платежей на 0,20 USDC и три отказа по правилам SpendGuard. Балансы получателя и Account сверены с `Transfer`. |
| `ac-no-permission`, `ac-relay-no-filter` | pass | Прямой перевод дал реверс `NoPermission` с трассировкой. Нарушения правил платежа отправлены в сеть и получили статус `FAILED` от Account. |
| `ac-collect` | pass | Все девять записей сверены по порядку, хешам и receipt. Отдельные регрессии покрывают изменения ролей в одном блоке, ротацию broadcaster и неполные ответы RPC. |
| `ac-report-hash` | pass | На свежем форке отчёт из `collect` подписан, записан и прочитан из контракта EAS. Хеш совпал с `keccak256` канонического JSON. |
| `ac-submission` | not_run | Публикация, видео и форма исключены из локальной приёмки. |

Forge — 58/58 тестов. На форке — 84/84 тестов модуля и 48/48 тестов сервиса.
Прошли две проверки типов, сверка npm-архива с исходниками и lockfile и запуск
сервиса из отдельной копии его каталога. `docs_check` зафиксировал 0 ошибок в снимке.

Первый отдельный запуск EAS получил `DeadlineExpired`: предыдущие fork-тесты
сдвинули время тестовой цепи. Повтор на свежем Anvil прошёл. Хеш отчёта
`0x34be95fea310d571dda60d3d179d9fd97e8a2eb2c8e896b5748d3c3c281026ff`
подтверждён повторным чтением локального сертификата EAS.

Полный отчёт и логи связаны с задачей Orca `task_0092733c2e80` в локальной доске LICENSR.
Основные логи — `03-forge-test.log`, `43-mod-test-fork.log`, `44-svc-test-fork.log`,
`54-demo-http.log`, `56-demo-receipts-verify.json`, `57-demo-usdc-delta.json`,
`73-report-proof-run2.log` и `74-eas-independent-readback.txt`.

Base mainnet, Vercel и сохранение первого неподтверждённого хеша после сбоя RPC
или рестарта нескольких экземпляров в этот прогон не входили.
