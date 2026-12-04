---
schema_version: 2
project: "licensr"
status: "draft"
authored_by: "agent"
updated_at: "2026-12-04"
verified_at: null
sources: ["https://docs.google.com/document/d/1MGaDyyB4eQnWcsbQqPJztCWQDHLrKc-WUuhCrpsnanE/edit?tab=t.0", "internal/notes/research/licensr-product-sources.md", "internal/wiki/product/glossary.md"]
id: "DOC-0002"
kind: "reference"
title: "Технический контекст и открытые решения LICENSR"
owner: "IrvinJang"
feature_ids: ["FEAT-0001","FEAT-0002","FEAT-0003","FEAT-0004"]
related_ids: ["DOC-0004"]
---

# Технический контекст и открытые решения LICENSR

## Факты о репозитории

В LICENSR проверены шаблон документации, её валидатор и его тесты. Приложение,
продуктовый runtime и интерфейсы здесь пока не представлены. Команды и фактический
статус реализации — в [справочнике разработки](development.md).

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
| Master Certificate | Эмитент | Версия аттестации, её хеш, область и срок действия | Issuer Accreditation |
| Agent Certificate | Эмитент | ID агента, хеши сборки, конфигурации и отчёта, публичный ключ предъявления, срок. ERC-8004 ID при наличии | Master Certificate |

**Выпуск.** Licensr готовит данные Agent Certificate из отчёта с исходом `passed`.
Эмитент подписывает выпуск. После подтверждения транзакции сертификант получает
UID записи. В предложении срок каждой записи ограничен сроком записи, на которую
она ссылается.

**Предъявление и проверка.** Сертификант отправляет ссылку на Agent Certificate
и подписывает рабочий HTTPS-запрос. Акцептор читает цепочку EAS, проверяет
доверенный адрес Licensr, совпадение `recipient` аккредитации с `attester`
обоих сертификатов, сроки, отзыв и область полномочий. Затем проверяет подпись
запроса ключом из Agent Certificate, свежесть и одноразовый `nonce`. Допуск
определяет политика акцептора. [EAS SDK](https://docs.attest.org/docs/developer-tools/eas-sdk) ·
[HTTP Message Signatures](https://www.rfc-editor.org/rfc/rfc9421.html).

**История работы.** Акцептор может подписать запись `Access Granted` после
допуска со ссылкой на Agent Certificate и запись `Work Completed` после
подтверждения результата со ссылкой на допуск к той же задаче. Предъявление и
записи о работе остаются черновиком технического контракта.

Предыдущий [глоссарий v5](https://github.com/irvinGoVibe/LICENSR/blob/197b9d2f840b9f9c48a6b7bf25c1b6f91d436161/internal/wiki/product/glossary.md) описывал кошелёк и ENS-имя
агента с опциональным ERC-8004 ID. В обсуждении предъявления также предложен
ID агента в Licensr с опциональной связью с ERC-8004. Решение о привязке
идентичности к ключу отмечено ниже.

## Вопросы к проектированию

Not decided: [execution-and-evidence] Где исполняются проверки и как хранить доказательства с разными правами доступа?

Not decided: [subject-binding] Как связать идентичность сертификанта, его ключ для предъявления, версию и конфигурацию агента?

Not decided: [credential-and-verification] Какой набор схем EAS и параметров сети утвердить для независимой проверки сертификата?

Not decided: [accreditation-evidence] Какой формат и правила отзыва утвердить для Issuer Accreditation, включая привязку доверенного адреса Licensr?

Not decided: [verification-failure] Что видит интегратор при недоступности источника статуса или доказательств?

Not decided: [implementation-stack] Какой стек и среды выбрать после согласования первого объёма работ?

Продуктовые правила и области проверки описаны в [Features](../product/features/README.md).
Примеры схем, API и стека из хендофов остаются материалом для обсуждения.
