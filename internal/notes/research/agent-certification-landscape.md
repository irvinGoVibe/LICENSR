---
schema_version: 2
project: "licensr"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["https://cloudsecurityalliance.org/articles/what-is-aiuc-1-understanding-the-framework-designed-to-secure-agentic-ai-systems", "https://www.wipfli.com/insights/articles/getting-to-know-aiuc-1-certification", "https://zeltser.com/aiuc-1-cert", "https://developer.visa.com/capabilities/trusted-agent-protocol/overview", "https://blog.cloudflare.com/secure-agentic-commerce/", "https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth", "https://blog.cloudflare.com/signed-agents/", "https://datatracker.ietf.org/doc/html/draft-ietf-webbotauth-httpsig-protocol", "https://withpersona.com/blog/what-is-know-your-agent-kya", "https://www.entrust.com/resources/learn/know-your-agent", "https://eips.ethereum.org/EIPS/eip-8004", "https://www.alchemy.com/overviews/erc-8004", "https://arxiv.org/abs/2606.26028", "https://digital-strategy.ec.europa.eu/en/faqs/navigating-ai-act", "https://techpolicy.press/the-eu-ai-act-is-not-ready-for-agents"]
id: "NOTE-0008"
kind: "note"
title: "Мировая практика проверки и сертификации AI-агентов"
occurred_at: "2026-12-05"
---

# Мировая практика проверки и сертификации AI-агентов

**Метод.** Веб-поиск 2026-12-05 по публичным источникам: сайты стандартов и
вендоров, блоги, IETF, EIP, arXiv. Большая часть источников — материалы
вендоров и консультантов; оценки распространения независимо не проверены.

## Слои практики

| Слой | Вопрос | Примеры | Зрелость |
|---|---|---|---|
| Идентичность | Кто это и от чьего имени | [Cloudflare Web Bot Auth](https://developers.cloudflare.com/bots/reference/bot-verification/web-bot-auth) и [signed agents](https://blog.cloudflare.com/signed-agents/); [Visa Trusted Agent Protocol](https://developer.visa.com/capabilities/trusted-agent-protocol/overview); Mastercard Agent Pay ([по описанию Cloudflare](https://blog.cloudflare.com/secure-agentic-commerce/)); KYA у [Persona](https://withpersona.com/blog/what-is-know-your-agent-kya) и [Entrust](https://www.entrust.com/resources/learn/know-your-agent); реестр идентичности [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) | Самый зрелый. Подпись HTTP-запросов по RFC 9421 идёт через IETF ([draft](https://datatracker.ietf.org/doc/html/draft-ietf-webbotauth-httpsig-protocol)) |
| Качество и безопасность | Безопасен ли агент | [AIUC-1](https://cloudsecurityalliance.org/articles/what-is-aiuc-1-understanding-the-framework-designed-to-secure-agentic-ai-systems); ISO/IEC 42001 и NIST AI RMF — на уровне организации | Ранний |
| Репутация | Что говорят другие | Реестр репутации ERC-8004 | Уязвим к Sybil-атакам |
| Регуляторика | Соответствует ли закону | EU AI Act | Агенты — обычные AI-системы; стандартов для агентов нет |

## Наблюдения

- **AIUC-1** — ближайший аналог сертификации агента. Шесть областей: приватность,
  безопасность, safety, надёжность, подотчётность, общественный вред. Сертификат
  на 12 месяцев, тестирование не реже раза в квартал, аудит аккредитованным
  аудитором; среди сертифицированных — ElevenLabs, Intercom Fin, UiPath
  ([Wipfli](https://www.wipfli.com/insights/articles/getting-to-know-aiuc-1-certification)).
- **Критика AIUC-1** ([Zeltser](https://zeltser.com/aiuc-1-cert)): стандарт не
  определяет, что такое агент, и объект сертификации выбирает вендор. Одна компания
  пишет стандарт, тестирует, выдаёт сертификат и продаёт страховку.
- **Visa и Mastercard** держат собственные реестры зарегистрированных агентов.
  Магазин проверяет подпись запроса по RFC 9421 и может связать агента с
  личностью покупателя. Подключение для магазинов необязательное.
- **KYA** привязывает агента к проверенному владельцу. Это практика вендоров,
  а не стандарт; знание, что агент легитимен, не доказывает легитимность каждого
  его действия.
- **ERC-8004.** Реестры идентичности и репутации работают в mainnet. Реестр
  валидации отозван на доработку под TEE ([Alchemy](https://www.alchemy.com/overviews/erc-8004)).
  После удаления Sybil-отзывов у 16% (Ethereum) — 87% (Base) оценённых агентов
  не осталось валидных отзывов ([arXiv](https://arxiv.org/abs/2606.26028)).
- **EU AI Act** не выделяет агентов в отдельную категорию; гармонизированных
  стандартов и руководств для агентов пока нет
  ([FAQ Еврокомиссии](https://digital-strategy.ec.europa.eu/en/faqs/navigating-ai-act),
  [Tech Policy Press](https://techpolicy.press/the-eu-ai-act-is-not-ready-for-agents)).

## Вывод для LICENSR

Не найдено практики, которая даёт **проверяемый машиной на каждый запрос
сертификат компетенции агента в конкретной области, выданный по методологии
эксперта**. Идентичность отвечает «кто это», AIUC-1 — «безопасна ли система
вендора». LICENSR дополняет эти слои, а не конкурирует с ними: подпись запросов
совпадает с механизмом Cloudflare и Visa
([контракт предъявления](../../wiki/architecture/contracts/presentation-signatures.md)).

Классификация агентов, построенная на этих выводах, —
[Агенты и стенды](../../wiki/product/agent-taxonomy.md).

## Ограничения

- Поиск один, без интервью и без чтения полных текстов стандартов.
- Детали Mastercard Agent Pay взяты только из описания Cloudflare.
- Статус ERC-8004 Validation Registry и формат ERC-8128 нужно сверить с первоисточниками.
