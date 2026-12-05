---
schema_version: 2
id: "DEC-0002"
project: "licensr"
kind: "decision"
title: "Бюджет Account с кошелька агента"
status: "draft"
authored_by: "agent"
owner: "Ярослав"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/stories/story-0003-spend-guard-module.md", "internal/notes/research/agent-spending-methodology.md"]
approved_by: null
approval_ref: null
decision_state: "proposed"
feature_ids: ["FEAT-0002"]
supersedes: null
related_ids: ["STORY-0003", "NOTE-0003"]
---

# Бюджет Account с кошелька агента

## Контекст

В [пункте «Пополнение» STORY-0003](../stories/story-0003-spend-guard-module.md#решения-для-mvp) бюджет Account оплачивает аккредитатор Licensr. В сценарии `onchain` источник бюджета меняется на кошелёк агента. Поле `supersedes` пусто, поскольку пункт Story не имеет отдельного ID решения.

## Варианты

| Вариант из раздела C исследования | Что даёт и чего требует |
|---|---|
| EIP-3009 через кошелёк Licensr, затем существующие `approve` и `fund` | Подходит до сдачи. Контракт прежний, средства разных сессий проходят через общий кошелёк |
| EIP-3009 через `SpendGuard.fundWithAuthorization` с `receiveWithAuthorization` | Прямое финансирование и возврат. Нужны новая версия контракта и обновление учёта настройки |
| EIP-3009 сразу на Account с последующей активацией | Нужны изменения контракта и обработка уже отправленной подписи |
| EIP-2612 `permit` и `transferFrom` | Нужны изменения контракта и обработка разрешения, которое уже отправили в сеть |
| Permit2 SignatureTransfer | Требует предварительного `approve` с газом за счёт агента |
| Прямой `transfer` агента на Account | Требует ETH у агента и отдельной привязки перевода к сессии |
| Coinbase Spend Permissions, ERC-7715 / ERC-7710, Safe Allowance Module | Аналоги делегирования трат, которые заменяют схему с Account Bloxchain |

## Решение

**[agent-funded-account]** Агент подписывает перевод бюджета Account по EIP-3009 со своего кошелька. Licensr оплачивает только газ.

До сдачи средства проходят через кошелёк Licensr и зачисляются на Account через существующий `fund`. Остаток после проверки остаётся на Account.

После сдачи SpendGuard v2 принимает авторизацию EIP-3009 и переводит бюджет на Account напрямую, минуя кошелёк Licensr. Остаток возвращается на кошелёк агента.

## Последствия

На этапе транзита Licensr ведёт учёт средств каждой сессии через общий кошелёк. Для прямого финансирования и возврата понадобятся новая версия SpendGuard и изменения в настройке Account и учёте пополнений.

Not decided: [refund-trigger] Кто и когда запускает возврат остатка в SpendGuard v2?

## Подтверждение

Выбор подтвердил Ярослав, эмитент методологии трат, 05.12.2026 в рабочей сессии координатора. Варианты разобраны в разделе C локального исследования `research-onchain-review.md`. Ссылка на одобрение этой редакции отсутствует.

## Реализация

Предлагаемая ссылка в Story оформлена как [черновой патч](../stories/story-0003-spend-guard-module/funding.draft.patch). Схема финансирования описывает план работ.
