# LICENSR — текущее состояние

Сводка обновляется по результатам проверок. Дата указана в каждой строке.

| Область | Состояние | Основание / время проверки |
|---|---|---|
| Позиционирование | Инфраструктура сертификации AI-агентов для эмитентов, сертификантов и акцепторов | [Обзор](wiki/product/overview.md), 04.12.2026 |
| Роли | Аккредитатор Licensr, эмитент, сертификант и акцептор | [Глоссарий](wiki/product/glossary.md#роли), 04.12.2026 |
| Возможности | Шесть карточек целевого продукта в draft/proposed: методологии, аттестация, сертификаты, проверка, каталог и надзор | [Features](wiki/product/features/README.md) и [Journey](wiki/product/journeys/journey-0001-agent-certification.md), 04.12.2026 |
| Первая версия | Основной сценарий — сертификация; отдельно описан и локально проверен модуль финансовых ограничений | [Модули](wiki/product/first-release-modules.md), [QA SpendGuard](wiki/stories/story-0003-spend-guard-module/qa/runs/2026-12-05-local-base-fork.md), 05.12.2026 |
| Сертификация | В демо-среде Vercel Production подтверждены выпуск Agent Certificate на Base mainnet, чтение публичного JSON и совпадение его хеша с EAS | [REL-0001](wiki/releases/rel-0001-manifest-publication.md), 05.12.2026 |
| ENS | Публичный Verify проверяет сертификат агента по ENS-имени. Для эмитента AX1 подтверждён просмотр аккредитации, программ и истории сертификатов | [REL-0002](wiki/releases/rel-0002-issuer-verification.md), 05.12.2026 |
| ENS-имена агентов | Выпущены админ-метод переименования и резерв из 157 меток. В production проверены отказы для зарезервированных имён и публичная проверка существующего сертификата | [REL-0008](wiki/releases/rel-0008-ens-agent-names.md), 06.12.2026 |
| ERC-8004 | Карточка и запись репутации проверялись локально с фейками; Base mainnet и 8004scan ожидают приёмки | [STORY-0006](wiki/stories/story-0006-erc8004-agent-card.md), 05.12.2026 |
| Повторная аттестация | Локальный API проверен с тестовыми подписями и подменами; полный браузерный сценарий с кошельком и живая сеть не входили в прогон | [STORY-0007](wiki/stories/story-0007-agent-reassessment/index.md), [QA](wiki/stories/story-0007-agent-reassessment/qa/runs/2026-12-05-local.md), 05.12.2026 |
| Каталог и надзор | Индексатор и MCP-сервер не реализованы; надзор описан как целевая возможность | [FEAT-0005](wiki/product/features/feat-0005-agent-discovery.md), [FEAT-0006](wiki/product/features/feat-0006-post-issuance-monitoring.md), 05.12.2026 |
| Контрольные прогоны Studio | x402 Spending Check и SpendGuard on Bloxchain запускаются из Workflows и сохраняют отчёты в аккаунте. Подтверждены серверные прогоны в кабинете для демонстрации | [REL-0005](wiki/releases/rel-0005-studio-workflow-controls.md), 06.12.2026 |
| Открытые вопросы | Объём первого выпуска, критерии успеха, оплата сертификации и технические решения | [Обзор](wiki/product/overview.md) и [технический контекст](wiki/architecture/technical-context.md), 04.12.2026 |

Каждая содержательная строка получает источник и дату проверки.
Linear snapshots снабжаются временем получения. Устаревший cache не объявляется
актуальным статусом. Сводка должна восстанавливаться из оригиналов.

Исходная сверка проведена по checkout `8a8f370a2de6dc79b6660277db2d3e457f66efff`. Проверки публичной верификации по ENS зафиксированы в [REL-0002](wiki/releases/rel-0002-issuer-verification.md).
