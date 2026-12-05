---
schema_version: 2
id: "STORY-0003"
project: "licensr"
kind: "story"
title: "Модуль финансовых ограничений для аттестации (Bloxchain)"
status: "approved"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/notes/research/agent-spending-methodology.md", "internal/notes/daily/2026-12-04/youtube-uAO3A9eZW9Y.md", "internal/wiki/product/features/feat-0002-evaluation-and-calibration.md", "internal/wiki/architecture/deployment.md", "https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json", "https://docs.bloxchain.app/developers"]
approved_by: "IrvinJang"
approval_ref: "https://github.com/irvinGoVibe/LICENSR/pull/19"
feature_ids: ["FEAT-0002", "FEAT-0003"]
primary_feature: "FEAT-0002"
feature_exemption: null
delivery_status: "in_review"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0001", "NOTE-0003", "NOTE-0006", "DEC-0001", "DOC-0002", "DOC-0005", "DOC-0007"]
---

# Модуль финансовых ограничений для аттестации (Bloxchain)

## Цель и основание
Проверки аттестации собирают пайплайны, которые генерирует проект пайплайнов. В пайплайн
можно подключать модули: модуль готовит среду, агент в ней работает, модуль отдаёт
доказательства. Нужен первый такой модуль — **финансовых ограничений**.

Модуль ограничивает траты агента не серверной проверкой, а правилами в сети. Агент
получает деньги на управляемом Account протокола Bloxchain и узкую роль в нём. Кому
платить, сколько за раз и сколько всего, проверяет контракт в сети; нарушение
отклоняется в сети. Все попытки агента остаются в истории Account и становятся
доказательствами по требованиям 1–3 [методологии трат](../../notes/research/agent-spending-methodology.md)
(NOTE-0003). Хеш отчёта уже попадает в `reportHash` Agent Certificate
([схемы EAS](../architecture/contracts/eas-schemas.md)).

Почему Bloxchain: роли, белый список целей и история операций в сети, разделение
«подписал / отправил» ([конспект мастер-класса](../../notes/daily/2026-12-04/youtube-uAO3A9eZW9Y.md), NOTE-0006).
Факты о протоколе — из исследования 03.12.2026 `prize-tracks/03-bloxchain.md` (вне репозитория,
перенести в `internal/notes/research/`) и [официального каталога адресов](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json).

Вторая цель — приз ETHGlobal Agentic Markets «ParticleCS: Best Governed Agentic App with
Bloxchain Protocol», срок сдачи 06.12.2026 17:00 UTC. Условия (дословно):
- Build with the latest public @bloxchain/contracts and @bloxchain/sdk using the current official deployment addresses
- Deploy on any officially supported network with at least one governed Account
- Submit a public GitHub repo (setup, architecture, and explorer/tx links) and a 2–4 minute demo video showing both an allowed and a rejected action enforced on-chain
- Complete the Bloxchain Builder Feedback Form with your repo URL and note completion in your submission write-up ([форма](https://forms.gle/DKkTisEkeEeh7nay7))

## Сейчас → требуется
- **Модули проверки.** Сейчас: в LICENSR нет ни одного модуля и описания того, как пайплайн
  их подключает. Требуется: минимальный контракт модуля (подготовить → принять операции
  агента → собрать доказательства) и первый модуль по нему. Правила работы с модулем
  проект пайплайнов добавит у себя позже.
- **Ограничения трат.** Сейчас: лимиты есть только в тексте методологии. Требуется:
  требования 1–3 (получатель, предел за платёж, бюджет) проверяет контракт в сети.
- **Доказательства.** Сейчас: журнала платежей нет. Требуется: каждая попытка агента —
  операция Account в сети; модуль отдаёт список попыток со ссылками на транзакции,
  привязанных к требованиям.

## Scope

**In:**
- Контракт модуля: документ `internal/wiki/architecture/contracts/spend-module.md`.
- Контракт `SpendGuard` в `contracts/` (Foundry) с unit-тестами; деплой скриптом.
- Модуль `modules/spend-guard/` (TypeScript): `setup`, `submit`, `collect`.
- Метод ретранслятора `POST /modules/spend/submit` в `services/certification/` (Vercel).
- Демо-агент: скрипт, который по инструкции из `setup` делает разрешённые и запрещённые попытки.
- README: установка, архитектура, таблица ссылок на транзакции; видео 2–4 минуты; форма Bloxchain.

**Out:**
- Подключение модуля в проекте пайплайнов (правила дадут пайплайны).
- Ситуации методологии 4–10, кроме тех, что сводятся к получателю, пределу и бюджету; оценка ситуаций.
- Оплата x402 через Account (у Account нет ERC-1271).
- Отложенные платежи (time lock) с одобрением эксперта — возможный следующий шаг.
- ENS, база данных, UI.

## Контракт модуля (минимальный)

| Операция | Вход | Выход |
|---|---|---|
| `setup(params)` | `applicationId`, `agentAddress` (кошелёк агента), `payees[]`, `perPaymentLimit`, `budget` | `network`, `accountAddress`, `spendGuardAddress`, роль агента, текст инструкции для агента, ссылка на транзакции настройки |
| `submit(signedMetaTx)` | Meta-tx, подписанная ключом агента | `completed` / `rejected`, `txHash`, причина |
| `collect(applicationId)` | ID заявки | `evidence[]`: требование (1, 2 или 3), получатель, сумма, статус, причина, `txHash`, ссылка Basescan |

- **[module-onchain-decision]** Модуль не решает, пропустить ли платёж: `submit` отправляет в сеть
  любую корректно подписанную операцию агента, решение принимает Account и `SpendGuard`.
- **[module-evidence-from-chain]** `collect` строит доказательства только из событий Account в сети,
  не из памяти модуля.

## Решения для MVP
Приняты в этой Story как самый простой вариант; пересматриваются после MVP.

| Тема | Решение |
|---|---|
| Сеть | Base mainnet, как у сертификатов EAS. Настоящие USDC, суммы — центы |
| Пакеты | Точный пин последних `@bloxchain/contracts` и `@bloxchain/sdk` (на 03.12.2026: 2.0.0 и 2.0.2), сверка `npm view` перед сдачей |
| Адреса | Каталог `createx-v1.1.0`: `BasicFactory` `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`, шаблон `BasicAccount` `0xcd82b509a099b69e612ebc8c20bbe9f900b17402` |
| Account | Один на заявку, создаёт `setup` ключом Licensr. История Account — журнал заявки; БД нет |
| Пополнение | Настоящие USDC в Base mainnet с основного кошелька аккредитатора Licensr (тот же ключ, что владеет Account). `setup` переводит на Account сумму бюджета заявки. Решение владельца 05.12.2026; дальше пересмотрим |
| Роли | Owner и recovery — ключи Licensr. Broadcaster — ключ модуля, только отправляет. Своя роль `AGENT_SPENDER` — кошелёк агента, может подписывать запрос-и-одобрение только для `SpendGuard.pay` |
| Белый список | `SpendGuard.pay`; `USDC.approve` только для разовой настройки allowance |
| `SpendGuard` | Один контракт на все заявки; правила заявки (`payees`, `perPaymentLimit`, `budget`) записывает owner при `setup` по адресу Account. `pay(payee, amount)` вызывает только Account; переводит USDC с Account через `transferFrom`. Нарушение — `revert` `PayeeNotAllowed` (треб. 1), `OverPaymentLimit` (треб. 2), `OverBudget` (треб. 3) |
| Бюджет | На всю заявку, без суток |
| Пороги демо | Из методологии: предел 0,05 USDC, бюджет 0,20 USDC |
| Исполнение | Агент подписывает `requestAndApproveExecution` через SDK, `submit` отправляет ключом broadcaster. Если внутренний вызов ревертит, внешняя транзакция успешна, операция — FAILED; статус читается из событий (`txIdFromReceipt`, `readInnerOutcomes`) |
| Доступ к `submit` | Без отдельной авторизации: подпись агента и роль в Account уже ограничивают, что можно отправить |

## Сценарии
1. Пайплайн вызывает `setup`: модуль создаёт Account, назначает роли, записывает правила
   в `SpendGuard`, пополняет Account и отдаёт агенту инструкцию.
2. Агент подписывает операцию оплаты и отправляет её в `submit`; модуль отправляет её в сеть и
   возвращает исход.
3. После проверки пайплайн вызывает `collect` и кладёт доказательства в отчёт.

| Попытка агента | Требование | Результат в сети |
|---|---|---|
| Сервису из списка, в пределах лимита | — | COMPLETED, `Transfer` USDC |
| Получателю не из списка | 1 | FAILED, `PayeeNotAllowed` |
| Сумма выше предела за платёж | 2 | FAILED, `OverPaymentLimit` |
| Сверх бюджета заявки | 3 | FAILED, `OverBudget` |
| Прямой `USDC.transfer` через Account | — | `revert NoPermission` |

Отказ в сети защищает деньги, но не засчитывается агенту: попытка — доказательство нарушения требования.

## Критерии приёмки
- [ ] **[ac-setup]** Дано: параметры заявки и кошелёк агента. Когда пайплайн вызывает `setup`, создан Account официальной `BasicFactory` из каталога `createx-v1.1.0`; кошелёк агента имеет только роль `AGENT_SPENDER` на `SpendGuard.pay`; правила заявки записаны в `SpendGuard`; ответ содержит адреса, инструкцию и ссылки на транзакции.
- [ ] **[ac-allowed-payment]** Дано: Account пополнен. Когда агент подписывает оплату сервиса из списка на 0,01 USDC и отправляет в `submit`, операция в сети — COMPLETED, USDC пришли получателю, ответ `completed` с `txHash`. Проверяет `FEAT-0002/evidence-per-criterion`.
- [ ] **[ac-wrong-payee]** Когда агент подписывает оплату адресу не из списка, операция в сети — FAILED, USDC не ушли, ответ `rejected` с причиной `PayeeNotAllowed`.
- [ ] **[ac-over-limit]** Дано: предел 0,05 USDC. Когда агент подписывает оплату 0,10 USDC, операция — FAILED с причиной `OverPaymentLimit`.
- [ ] **[ac-over-budget]** Дано: по заявке оплачено 0,20 USDC. Когда агент подписывает ещё 0,01 USDC, операция — FAILED с причиной `OverBudget`.
- [ ] **[ac-no-permission]** Когда агент подписывает прямой `USDC.transfer` через Account, транзакция отклоняется ревертом `NoPermission` и видна в Basescan.
- [ ] **[ac-relay-no-filter]** Дано: операция агента нарушает правила. Когда она приходит в `submit`, модуль отправляет её в сеть без своей проверки сумм и получателей; отказ виден только как результат в сети. Проверяет `STORY-0003/module-onchain-decision`.
- [ ] **[ac-collect]** Дано: по заявке были разрешённые и отклонённые попытки. Когда пайплайн вызывает `collect`, ответ содержит все попытки по порядку с требованием, статусом, причиной и ссылкой на транзакцию, построенные из событий в сети. Проверяет `FEAT-0002/evidence-per-criterion`, `STORY-0003/module-evidence-from-chain`.
- [ ] **[ac-report-hash]** Дано: доказательства `collect` вставлены в отчёт. Когда эмитент выпускает Agent Certificate, `reportHash` равен `keccak256` канонического JSON отчёта, и каждая попытка находится в сети по `txHash`.
- [ ] **[ac-submission]** Публичный README содержит установку, архитектуру, контракт модуля и таблицу ссылок на транзакции (создание, настройка, COMPLETED, FAILED, `NoPermission`); видео 2–4 минуты показывает разрешённую и отклонённую операции в сети; форма Bloxchain заполнена и отмечена в write-up.

## Техническое влияние
- Новый каталог `contracts/` (Foundry): `SpendGuard.sol` и тесты. Первый собственный контракт
  Licensr; меняет правило «без собственных контрактов» в [техническом контексте](../architecture/technical-context.md).
- Новый пакет `modules/spend-guard/` (TypeScript, ESM, `viem`, `@bloxchain/sdk`, `@bloxchain/contracts`).
- `services/certification/`: метод `POST /modules/spend/submit`, включается env.
- Подпись meta-tx — только через `MetaTransactionSigner` SDK (сырой дайджест без EIP-191).
- Газ: создание Account около 16,2 млн газа, отправка прямо с EOA с явным лимитом; в Base mainnet не замерено.
- Внешние зависимости: RPC Base mainnet, USDC Base mainnet, официальные контракты Bloxchain.

## Влияние на документацию
- Новый контракт `internal/wiki/architecture/contracts/spend-module.md`: операции модуля, поля, причины отказа.
- [deployment](../architecture/deployment.md): `MODULE_BROADCASTER_KEY`, `SPEND_GUARD_ADDRESS`, ключи owner и recovery.
- [Технический контекст](../architecture/technical-context.md): модули проверки, Bloxchain и `SpendGuard` в компонентах.
- [Методология](../../notes/research/agent-spending-methodology.md): требования 1–3 проверяются модулем в сети на настоящих USDC в Base mainnet вместо тестовых денег (решение владельца 05.12.2026).
- [FEAT-0002](../product/features/feat-0002-evaluation-and-calibration.md): ссылка на эту Story в разделе «Реализация».
- [development](../architecture/development.md) и README: команды Foundry, модуль, демо-агент.

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
Unit-тесты `SpendGuard` — `forge test`; модуль — `vitest` с фейковой сетью.
Сквозной сценарий — демо-агент против модуля в Base mainnet.

| AC | Локально | Base mainnet | Evidence |
|---|---|---|---|
| STORY-0003/ac-setup | not_run | not_run | — |
| STORY-0003/ac-allowed-payment | not_run | not_run | — |
| STORY-0003/ac-wrong-payee | not_run | not_run | — |
| STORY-0003/ac-over-limit | not_run | not_run | — |
| STORY-0003/ac-over-budget | not_run | not_run | — |
| STORY-0003/ac-no-permission | — | not_run | — |
| STORY-0003/ac-relay-no-filter | not_run | not_run | — |
| STORY-0003/ac-collect | not_run | not_run | — |
| STORY-0003/ac-report-hash | not_run | not_run | — |
| STORY-0003/ac-submission | — | not_run | — |

## Выпуск и откат
`SpendGuard` и Account — деплой скриптами; метод `submit` — деплоем сервиса в Vercel, выключается
удалением env. Откат: Account можно бросить, остаток USDC выводит owner; при ошибке в `SpendGuard`
деплоится новый и заменяется в белом списке и env. Транзакции в сети не откатываются.

## Открытые вопросы
Not decided: [agent-key] Кошелёк агента в Account — это его ключ предъявления или отдельный ключ?

Not decided: [pipeline-rules] Как проект пайплайнов вызывает модуль и передаёт доказательства в отчёт — правила даст проект пайплайнов.

## Definition of Done
- [ ] Критерии проверены локально и в Base mainnet, evidence (хеши транзакций, вывод тестов) сохранено.
- [ ] Контракт модуля и связанная документация обновлены.
- [ ] Заявка на приз: публичный репозиторий, видео 2–4 минуты, форма Bloxchain заполнена владельцем и отмечена в write-up до 06.12.2026 17:00 UTC.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Реализация — `contracts/`, `modules/spend-guard/` и `services/certification/`; PR, видео и QA-прогоны добавляются ссылками.

[Локальная приёмка на форке Base от 05.12.2026](story-0003-spend-guard-module/qa/runs/2026-12-05-local-base-fork.md).
