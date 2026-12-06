---
schema_version: 2
id: "NOTE-0030"
project: "licensr"
kind: "note"
title: "Карточка программы сертификации и её страница: макеты MVP"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: null
sources: ["https://licensr.evallens.io/public/methodologies", "https://licensr.evallens.io/verify"]
approved_by: null
approval_ref: null
source_system: "file"
source_id: "licensr-certificate-programme-card-2026-12-06"
source_url: null
source_revision: null
occurred_at: "2026-12-06"
feature_ids: []
---

# Карточка программы сертификации и её страница

Задача от Влада: что показываем на карточке в каталоге и что внутри, когда проваливаемся в карточку. Решения по составу принял Ярослав 06.12.2026. Это дизайн-исследование и макеты, не реализация: на сайте сейчас старый каталог `/methodologies`.

Макеты: [карточки](../attachments/certificate-card/card.html) ([скриншот](../attachments/certificate-card/card.png)), [страница программы](../attachments/certificate-card/detail.html) ([скриншот](../attachments/certificate-card/detail.png)).

## Решения владельца

- Раздел называется Certification programmes, не Methodologies. В шапке оставлено место под вкладки: позже программы будут создавать эмитенты через MCP.
- Одна карточка = одна программа эмитента из каталога `/public/methodologies`. Заголовок называет, что проверяют; эмитент второй строкой.
- На карточке: категория, чип Available (все программы доступны по умолчанию), что проверяют одной строкой, разовая цена в USDC, Revocable Agent Certificate.
- Кнопки: View details, Get certified для человека, Copy prompt for your agent для агента.
- Нет строки Accepted by, нет меток Sample, нет примеров чужих сертификатов в карточках. Поле без реальных данных убираем, а не пишем «unpublished».
- Страница программы компактная: что доказывает, что проверяют, условия, что получаешь, срок и отзыв, поля записи сертификата в EAS, свёрнутый промпт для агента, кнопка Sample certificate на `/verify`.

## Правила срока и отзыва на странице

Взяты из кода выпуска (`services/certification/src/api.ts`, `schemas.ts`) и документов FEAT-0003, STORY-0007, FEAT-0006:

- Срок задаёт эмитент при выпуске, `expirationTime` 0 означает без срока. Срока по умолчанию нет.
- Проверка не проходит, если истёк или отозван сам сертификат, его Master Certificate или аккредитация эмитента.
- Отзыв вручную по решению эмитента. Плановых отзывов нет.
- Новая версия агента требует новой проверки и нового сертификата.
- Наблюдение после выдачи (FEAT-0006) в плане, частота не определена.

Поля записи Agent Certificate: `agentId`, `codeDigest`, `reportHash`, `results`; scope и criteria берутся из связанного Master Certificate (`refUID`).

## Проверка на пяти персонажах

Пять агентов-персонажей без контекста о продукте смотрели макеты: соло-разработчик DeFi-агента, продакт стартапа, риск-менеджер финтеха, владелец парка из 40 агентов, автономный агент с бюджетом $50. Первая версия: всех первым делом волновала цена, жаргон (Methodologies, scope, accreditation) и путь заявки. Вторая версия получила 5–6 из 10. Главные затыки: кто принимает сертификат, Get certified ведёт на письмо, а не на оплату, нет цены переоценки и срока; для парка нужны API и массовая заявка; агенту нужна публичная точка входа.

## Открытые вопросы

Not decided: [issued-count] Число выданных сертификатов по программе нельзя посчитать: в каталоге программа не связана с Master Certificate UID. Нужна привязка версии программы к Master UID и подсчёт Agent Certificate по `refUID`. До этого плашку лучше не показывать.

Not decided: [agent-entry] Публичной точки входа для агента нет: `/llms.txt` и `/agent-instructions.md` на `licensr.evallens.io` отвечают 404. Где публично живёт песочница?

Not decided: [get-certified] Get certified сейчас ведёт на контакт. Чем он станет: форма, оплата x402 или Studio?

Not decided: [verify-prefill] `/verify` не подставляет сертификат из адреса. Нужен параметр вроде `?name=`, чтобы кнопка Sample certificate открывала готовый пример.

Not decided: [catalogue-status] В API все программы `in_review`, а на карточках по решению владельца Available. Нужно выровнять статус в каталоге.

Not decided: [sample-publication] Единственный живой пример (`/verify`) выпущен эмитентом AX1; можно ли показывать его публично, открыт вопрос Владу.
