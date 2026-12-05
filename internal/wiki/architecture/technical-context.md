---
schema_version: 2
project: "licensr"
status: "draft"
authored_by: "agent"
updated_at: "2026-12-06"
verified_at: null
sources: ["https://docs.google.com/document/d/1MGaDyyB4eQnWcsbQqPJztCWQDHLrKc-WUuhCrpsnanE/edit?tab=t.0", "internal/notes/research/licensr-product-sources.md", "internal/wiki/product/glossary.md", "internal/wiki/stories/story-0010-acceptor-receipts/index.md"]
id: "DOC-0002"
kind: "reference"
title: "Технический контекст и открытые решения LICENSR"
owner: "IrvinJang"
feature_ids: ["FEAT-0001","FEAT-0002","FEAT-0003","FEAT-0004"]
related_ids: ["DOC-0004", "DEC-0001", "DOC-0008", "FEAT-0005", "STORY-0006", "STORY-0010", "DOC-0016"]
---

# Технический контекст и открытые решения LICENSR

## Факты о репозитории

В репозитории находятся сервис сертификации, демо-интерфейсы и модуль финансовых
ограничений. Пути, команды и границы проверок — в [справочнике разработки](development.md);
факт выпуска в среде подтверждается отдельно в [реестре релизов](../releases/README.md).

## Варианты, упомянутые в ванпейджере

| Направление | Возможная роль |
|---|---|
| EvalLens Engine | Исполнение методологий оценки, обработка доказательств и калибровка валидаторов. |
| ERC-8004 | Идентичность агента и связь результата проверки с этой идентичностью. |
| EAS | Выпуск, независимая проверка и отзыв сертификатов. |
| ENS | Человекочитаемые имена агентов и эмитентов. |
| x402 | Автоматизированная оплата услуг сертификации. |

Это исходные направления для рассмотрения. Выбор границ сервисов, сети, хранилищ
и контрактов предстоит согласовать. [Ванпейджер](https://docs.google.com/document/d/1MGaDyyB4eQnWcsbQqPJztCWQDHLrKc-WUuhCrpsnanE/edit?tab=t.0).

## Предложение по выпуску и предъявлению в EAS

Цепочка выпуска — **Issuer Accreditation → Master Certificate → Agent Certificate**.
Названия и полномочия соответствуют [глоссарию](../product/glossary.md#сертификат-и-допуск).
Для независимой проверки предлагается хранить три связанные записи в одном
контракте EAS. Каждая дочерняя запись ссылается на предыдущую через `refUID`.
[Связанные записи EAS](https://docs.attest.org/docs/tutorials/referenced-attestations).

| Запись | Подписант | Предлагаемые данные | Ссылка `refUID` |
|---|---|---|---|
| Issuer Accreditation | Licensr | Кошелёк эмитента в `recipient`, методология, область полномочий и срок | Пусто |
| Master Certificate | Эмитент | Версия аттестации, её хеш, область, поля (критерии с порогами) и срок действия | Issuer Accreditation |
| Agent Certificate | Эмитент | ID агента в ERC-8004, хеш манифеста агента, хеш отчёта, оценки по полям Master Certificate, публичный ключ предъявления (владелец записи агента), срок | Master Certificate |

**Объём MVP.** Выбран самый простой рабочий вариант:

- Для выпуска и проверки сертификатов используются стандартный контракт EAS и три схемы.
- Один Master Certificate на версию аттестации.
- Эмитент подписывает выпуск и отзыв обоих сертификатов, транзакцию отправляет и
  оплачивает Licensr через `attestByDelegation` и `revokeByDelegation`. Атестером
  записи остаётся подписавший эмитент. [Delegated attestations](https://docs.attest.org/docs/core--concepts/delegated-attestations).
- Контракт EAS при выпуске проверяет только существование записи по `refUID`.
  Сроки и отзыв всей цепочки проверяет акцептор при предъявлении.
- Сертификат агента действителен, только если ни одно звено цепочки не отозвано
  и не истекло. Отзыв аккредитации или Master Certificate делает недействительными
  все сертификаты агентов под ним.
- Продления нет: при новой версии агента или аттестации выпускается новый сертификат.
- Модуль сертификации — HTTP API на TypeScript с EAS SDK, сеть Base mainnet.
  Схемы, API и правила проверки — в [STORY-0001](../stories/story-0001-certification-module.md).

**Агент и аттестация.** Решение — [DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md).
Версия агента — хеш канонического JSON манифеста (модель, промпт, инструменты,
источники знаний, код оркестрации, конфигурация, права); он записывается в `codeDigest`.
Агент проходит аттестацию чёрным ящиком: работает в своей среде, приходит на стенд
как к акцептору и подписывает запросы и результаты ключом предъявления. Этот ключ
становится `recipient` Agent Certificate. Формат манифеста v0 и его канонизация
описаны в [контракте API](contracts/certification-api.md) и реализации
[`manifest.ts`](../../../services/certification/src/manifest.ts).

**Выпуск.** Licensr готовит данные Agent Certificate из отчёта с исходом `passed`.
Эмитент подписывает выпуск. После подтверждения транзакции сертификант получает
UID записи.

**Предъявление и проверка.** Сертификант отправляет ссылку на Agent Certificate
и подписывает рабочий HTTPS-запрос. Акцептор сначала проверяет подпись, свежесть
и одноразовый `nonce` — это не требует сети. Затем читает цепочку EAS: доверенный
адрес Licensr, совпадение `recipient` аккредитации с `attester` обоих сертификатов,
сроки и отзыв каждого звена, область полномочий и совпадение ключа подписи с
`recipient` Agent Certificate. Допуск определяет политика акцептора. Формат подписи и порядок проверки —
[контракт предъявления](contracts/presentation-signatures.md). [EAS SDK](https://docs.attest.org/docs/developer-tools/eas-sdk) ·
[HTTP Message Signatures](https://www.rfc-editor.org/rfc/rfc9421.html).

**История работы.** Вместо записи EAS на каждую задачу акцептор подписывает
off-chain квитанции о допуске и итоге; Licensr публикует в Base корни эпох квитанций
и накопительные счётчики и оплачивает газ. Решение и правила —
[STORY-0010](../stories/story-0010-acceptor-receipts/index.md), форматы —
[контракт SDK](contracts/acceptor-sdk.md). В коде есть формат квитанции, эпохи,
клиент SDK и схемы; сервисная часть реализуется, поведение не выпущено.

Предыдущий [глоссарий v5](https://github.com/irvinGoVibe/LICENSR/blob/197b9d2f840b9f9c48a6b7bf25c1b6f91d436161/internal/wiki/product/glossary.md) описывал кошелёк и ENS-имя
агента с опциональным ERC-8004 ID. В обсуждении предъявления также предложен
ID агента в Licensr с опциональной связью с ERC-8004. Решение 05.12.2026: ID агента —
запись в Identity Registry ERC-8004, её владелец — ключ предъявления; карточку агента
выпускает Licensr и передаёт запись агенту. Результат сертификации дублируется записью
в Reputation Registry ERC-8004 ([FEAT-0005](../product/features/feat-0005-agent-discovery.md),
[STORY-0006](../stories/story-0006-erc8004-agent-card.md), локальная реализация).

## Модуль финансовых ограничений для аттестации

[STORY-0003](../stories/story-0003-spend-guard-module.md) добавляет сценарий проверки
трат агента. Bloxchain Account ограничивает действия его ключа, а отдельный контракт
SpendGuard проверяет получателя, сумму платежа и бюджет заявки. Модуль собирает
события сети для отчёта аттестации. [Контракт модуля](contracts/spend-module.md).

## Вопросы к проектированию

Not decided: [execution-and-evidence] Как хранить доказательства аттестации с разными правами доступа? Где исполняется агент, решено в DEC-0001.

Связь сертификанта, ключа и версии агента выбрана в [DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md).

Not decided: [manifest-verification] Нужна ли проверка заявленного манифеста (например, через TEE) и как показать акцептору уровень доверия к нему?

Для текущего MVP схемы и параметры сети описаны в [контракте EAS](contracts/eas-schemas.md).
Not decided: [credential-and-verification] Достаточны ли эти схемы и параметры для независимых интеграторов и как их утвердить?

Not decided: [accreditation-evidence] Какой формат и правила отзыва утвердить для Issuer Accreditation, включая привязку доверенного адреса Licensr?

Not decided: [verification-failure] Что видит интегратор при недоступности источника статуса или доказательств?

Текущий стек и среды указаны в [development](development.md) и [deployment](deployment.md);
Not decided: [implementation-stack] Какие стек и среды выбрать для дальнейшего развития продукта?

Продуктовые правила и области проверки описаны в [Features](../product/features/README.md).
Примеры из хендофов, не включённые в текущие контракты, остаются материалом для обсуждения.
