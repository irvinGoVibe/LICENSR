---
schema_version: 2
id: "DOC-0017"
project: "licensr"
kind: "reference"
title: "LICENSR · продуктовая схема и развёртывание"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["internal/wiki/product/journeys/journey-0001-agent-certification.md", "internal/wiki/product/journeys/journey-0002-issuer-workspace.md", "internal/wiki/architecture/contracts/eas-schemas.md", "internal/wiki/releases/rel-0001-manifest-publication.md", "internal/wiki/releases/rel-0002-issuer-verification.md", "https://github.com/irvinGoVibe/LICENSR/blob/046e864227f15f902f2a9a3df928ce2b0fa23a69/internal/wiki/releases/rel-0003-issuer-workspace-live.md", "https://vercel.com/irvingovibes-projects/licensr-site/dpl_B7RJVmahiZjqH4fwtBLdMnMD7Ynj"]
related_ids: ["JOURNEY-0001", "JOURNEY-0002", "STORY-0007", "STORY-0008", "STORY-0010", "STORY-0011", "REL-0001", "REL-0002"]
---

# LICENSR · продуктовая схема и развёртывание

LICENSR аккредитует эмитентов и помогает им выпускать проверяемые сертификаты для конкретных версий агентов. Эмитент задаёт методику и подписывает выпуск. Сертификант подаёт агента на аттестацию. Акцептор проверяет сертификат и решает, допускать ли агента к работе. [Роли](../product/glossary.md) · [Путь сертификации](../product/journeys/journey-0001-agent-certification.md)

## Продуктовая схема

Сплошные стрелки показывают существующие связи в выпущенном продукте или в выпущенных компонентах. Пунктир отмечает переходы, где сквозной пользовательский сценарий требует интеграции либо приёмки.

```mermaid
flowchart TD
    Issuer["Эмитент"] --> Studio["Studio · заявка, методика, версии"]
    Studio --> Sandbox["Стенд · контрольные прогоны x402 и SpendGuard"]
    Studio --> Catalog["Сайт · каталог методик"]
    Studio --> Admin["Аккредитатор LICENSR · проверка пакета"]
    Admin -.-> Accreditation["Issuer Accreditation · Base EAS"]
    Accreditation --> Master["Master Certificate · версия и критерии"]
    Master -.-> Catalog

    Catalog -.-> Intake["Сертификант · заявка и манифест версии агента"]
    Intake -.-> Assessment["Официальная аттестация · баллы, отчёт, доказательства"]
    Assessment -.-> Certificate["Agent Certificate · баллы, хеш отчёта и хеш версии"]
    Master --> Certificate
    Certificate --> Manifest["Публичный манифест версии"]
    Certificate --> Verify["Verify · проверка цепочки, срока и отзыва"]
    Manifest --> Verify
    Identity["ERC-8004 · карточка агента и связанные сертификаты"] --> Verify
    Names["ENS · поиск агента и эмитента"] --> Verify

    Certificate -.-> Repeat["Повторная аттестация изменённой версии"]
    Verify -.-> Acceptor["Акцептор · допуск по подписанному запросу"]
    Acceptor -.-> Receipts["Квитанции · предъявление и исход работы"]
    Receipts -.-> History["Work history · счётчики и доказательства"]
    History -.-> Verify
    Acceptor -.-> Incident["Сигнал об инциденте → решение эмитента об отзыве"]
```

### Что можно увидеть сейчас

| Модуль | Наблюдаемое состояние |
| --- | --- |
| Studio, админка и стенд методик | Публичные экраны Studio и админки отвечают. Кабинет позволяет работать с версиями методик и контрольными прогонами. MCP относится к проектам эмитента. Живой проход через вход, одобрение пакета и подпись Master Certificate требует отдельной приёмки. [Studio](https://licensr.evallens.io/studio) · [Админка](https://licensr.evallens.io/admin) · [Метаданные MCP](https://licensr.evallens.io/.well-known/oauth-protected-resource/mcp) |
| Каталог методик | На дату сверки API возвращает три методики в статусе `in_review`, у всех пустой `masterCertificateUid`. Карточки показывают описание, правила и цену. Маршрут из каталога в оформленную заявку на аттестацию ещё нужно связать. [Витрина](https://licensr.evallens.io/methodologies) · [Данные каталога](https://licensr.evallens.io/public/methodologies) |
| Выпуск, манифест и Verify | Выпуск и проверка имеют подтверждение на Base mainnet. У агента AX1 `#1233943` публичный Verify вернул статус `valid`, балл `2 / 2` и `manifestMatches: true`. Карточка ERC-8004 вернула уровень `certified` и связанный сертификат. [Verify](https://licensr.evallens.io/verify) · [Сертификат AX1](https://licensr.evallens.io/certificates/0x59169365a373892addee5c37b7a571c82e1ed461459ae41eedbfce29d5e5347b/verify?include=transaction) · [Карточка агента](https://licensr.evallens.io/agents/8453/1233943) |
| Повторная аттестация | Публичный предпросмотр для сертификата AX1 ранее ответил, что эмитент не включил бесплатный повтор для этой версии. Сквозной выпуск на изменённый манифест для включённой программы остаётся отдельной проверкой. [STORY-0007](../stories/story-0007-agent-reassessment/index.md) |
| Допуск и история работы | Код пилота акцептора проверяет подписанный запрос перед x402-оплатой. У проверенного сертификата AX1 API вернул ноль эпох и `workHistory.stats: null`. Балл `2 / 2` получен при аттестации. [Пилот акцептора](https://github.com/irvinGoVibe/LICENSR/tree/046e864227f15f902f2a9a3df928ce2b0fa23a69/services/acceptor-gate) · [Квитанции сертификата](https://licensr.evallens.io/certificates/0x59169365a373892addee5c37b7a571c82e1ed461459ae41eedbfce29d5e5347b/receipts) |
| Поиск агентов | Карточка по известному ERC-8004 ID доступна. Поиск подходящих агентов по задаче, области применения и подтверждённой аттестации описан как отдельная возможность. [Каталог агентов](../product/features/feat-0005-agent-discovery.md) |

## Схема серверов и данных

```mermaid
flowchart TD
    Public["licensr.evallens.io · основной домен"] --> Vercel
    Legacy["licensr-certification.vercel.app · старый адрес"] --> Vercel

    subgraph Vercel["Vercel · проект licensr-site"]
        Site["Next.js · сайт и страница каталога"]
        Cert["Hono в Node.js-функции · Verify, выпуск, отзыв, демо /stand"]
        Cron["Vercel Cron · манифесты, эпохи, счётчики"] --> Cert
        Site -->|маршруты сертификации| Cert
    end

    Site -->|Studio, Admin, вход, MCP, данные каталога| Caddy
    subgraph VPS["VPS 149.28.149.116"]
        Caddy["Caddy · статика Studio и прокси"] --> Workspace["licensr-workspace · Bun под systemd"]
        Workspace --> DB["SQLite · проекты, версии, заявки и сессии"]
        Workspace --> Runs["agent-check · контрольные прогоны"]
    end

    Workspace -.->|аккредитация и выпуск Master Certificate| Cert
    Cert --> Blob["Vercel Blob · манифесты, операции выпуска, квитанции"]
    Cert --> Base["Base mainnet · EAS и ERC-8004"]
    Cert --> Ethereum["Ethereum mainnet · ENS"]
```

| Где | Код, роль и подтверждение |
| --- | --- |
| Vercel, проект `licensr-site` | [Сайт](../../../services/landing) и [сервис сертификации](../../../services/certification) собираются в одном проекте. Публичные маршруты `/verify`, `/stand` и `/certificates/:uid/verify` обслуживает функция того же деплоя. Оба домена указывают на production deployment `dpl_B7RJVmahiZjqH4fwtBLdMnMD7Ynj`, состояние `READY`, регион функций `iad1`. Git SHA развёрнутой сборки — `046e864227f15f902f2a9a3df928ce2b0fa23a69`. [Деплой](https://vercel.com/irvingovibes-projects/licensr-site/dpl_B7RJVmahiZjqH4fwtBLdMnMD7Ynj) · [Маршрутизация в этом коммите](https://github.com/irvinGoVibe/LICENSR/blob/046e864227f15f902f2a9a3df928ce2b0fa23a69/services/landing/next.config.ts) |
| Cron проекта Vercel | В настройках деплоя зарегистрированы повтор публикации манифестов в 03:00 UTC, сбор пакета квитанций каждый час и обновление счётчиков в 03:30 UTC. Успешный цикл публикации квитанций и счётчиков не подтверждён этой сверкой. [Расписание в развёрнутом коммите](https://github.com/irvinGoVibe/LICENSR/blob/046e864227f15f902f2a9a3df928ce2b0fa23a69/services/landing/vercel.json) |
| VPS и Studio | По записи выпуска код кабинета лежит в `/srv/licensr/app`, статика Studio — в `/srv/licensr/studio`. Коммит VPS из записи выпуска — `a65feaded82a53f4369195283dc2d55021225bdc`. Caddy отвечает на прямом адресе origin, `/health` вернул `200` и `status: ok`. Процесс, SQLite, текущий SHA и настройки на VPS напрямую по SSH не проверялись. [Health VPS](https://licensr-149-28-149-116.sslip.io/health) · [Запись выпуска VPS](https://github.com/irvinGoVibe/LICENSR/blob/046e864227f15f902f2a9a3df928ce2b0fa23a69/internal/wiki/releases/rel-0003-issuer-workspace-live.md) |
| Vercel Blob | Публичное хранилище содержит опубликованные манифесты и предназначено для файлов эпох квитанций. Приватное хранит служебные данные выпуска и квитанций. Для сертификата AX1 общедоступный манифест читается и совпадает с `codeDigest`. [Публикация манифеста](../releases/rel-0001-manifest-publication.md) · [Манифест AX1](https://licensr.evallens.io/manifests/0x69678d9c92fc1d4d9809c6af8a1e14373c8eba78ff1d8bd822c49ae1379ac390) |
| Base и Ethereum | В Base EAS хранит цепочку Issuer Accreditation → Master Certificate → Agent Certificate, включая критерии, результаты и хеши. ERC-8004 хранит идентичность агента. ENS обслуживает имена на Ethereum. [Схемы записей](contracts/eas-schemas.md) · [Публичный поиск эмитента AX1](https://licensr.evallens.io/names/ax1.licensr.eth/issuer) |

Исходный код находится в одном репозитории [irvinGoVibe/LICENSR](https://github.com/irvinGoVibe/LICENSR), основная ветка `main`. Код на VPS и в Vercel выкладывается отдельно, поэтому у серверов могут быть разные коммиты.

## Связи, которые нужно закрыть

Порядок ниже предложен для обсуждения.

1. **Studio → админка → сертификация → каталог.** Провести один пакет до подтверждённого выпуска Master Certificate. Проверить, что опубликованная карточка той же методики показывает `Accredited` и правильный UID. [Кабинет эмитента](../stories/story-0008-issuer-workspace-mvp/index.md)
2. **Каталог → заявка → официальный прогон → Agent Certificate.** Связать заявку с версией методики и манифестом, а результаты официального прогона — с выпуском. Для отчёта зафиксировать постоянное хранилище, способ авторизованного чтения и проверку по `reportHash`. Для двух прогонов AX1 подтверждённая копия отчёта найдена локально во временной папке. Постоянный серверный экземпляр этого отчёта не подтверждён. [Путь сертификации](../product/journeys/journey-0001-agent-certification.md) · [Схемы и поля EAS](contracts/eas-schemas.md)
3. **Agent Certificate → запрос акцептора → квитанции → Verify.** Подключить один пилотный сервис. Проверить предъявление сертификата, допуск, подпись квитанции об исходе, публикацию эпохи и отображение счётчиков. Доставку сигнала об инциденте эмитенту проверить отдельным сценарием. [Квитанции](../stories/story-0010-acceptor-receipts/index.md) · [SDK и сигнал эмитенту](../stories/story-0011-acceptor-sdk/index.md)
4. **Изменённая версия → повторная аттестация → новый сертификат.** Взять программу с включённым повтором и сверить путь от нового манифеста через сохранённый отчёт до нового UID с новым `codeDigest`. [Повторная аттестация](../stories/story-0007-agent-reassessment/index.md)

Сверка 6 декабря 2026 года охватывала публичные HTTP-маршруты, ответы API и метаданные Vercel. Вход под ролями, прямую проверку VPS и новые транзакции в Base или Ethereum оставили за пределами этой сверки.
