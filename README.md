# Project OS v3

Шаблон внутренней документации и повторяемой работы над продуктом.
Git хранит оригиналы; интерфейсы поиска и внешние интеграции подключаются отдельно.
Редакция стандарта — v3, формат метаданных сохраняет `schema_version: 2`.

## Начать

- Человеку: [Home](Home.md).
- Агенту: [AGENTS](AGENTS.md) → [карта чтения](PROJECT-ENTRYPOINT.md).
- Структура и процедуры: [Wiki](internal/wiki/index.md), [Processes](internal/wiki/processes/README.md).
- Новый или существующий проект: [Adoption](internal/wiki/processes/adoption.md).
- Изменения: [CHANGELOG](CHANGELOG.md).

## Аттестация трат агента · Particle CS

В LICENSR агент выполняет проверочные платежи с управляемого Bloxchain Account.
Владелец задаёт правила и бюджет, агент подписывает запрос, а ретранслятор отправляет
его в сеть. SpendGuard проверяет получателя, лимит платежа и общий бюджет. Возвращённые
из блокчейна результаты используются как доказательства в отчёте аттестации.

- [Solidity-контракт и тесты](contracts/). Запуск из `contracts/` — `forge build` и `forge test`.
- [TypeScript-модуль и локальное демо](modules/spend-guard/README.md). Запуск из каталога модуля —
  `npm ci`, `npm run typecheck` и `npm test`.
- [Контракт модуля](internal/wiki/architecture/contracts/spend-module.md) и
  [требования STORY-0003](internal/wiki/stories/story-0003-spend-guard-module.md).
- [Обратная связь для Bloxchain](FEEDBACK.md).

Публичные ссылки на транзакции Licensr появятся после сквозной проверки в Base mainnet.

## Licensr в сети

<!-- onchain:start -->
Данные из сети на 2026-12-06 04:46:30 UTC. Собирает `python3 scripts/onchain_activity.py`.

| Показатель | Значение |
|---|---|
| Событий Licensr в сети | 49 |
| Сертификатов агентов | 10 |
| Master Certificate | 9 |
| Аккредитаций эмитентов | 19 |
| Отзывов | 7 |
| Транзакций с адреса Licensr (base) | 97 |
| Транзакций с адреса Licensr (ethereum) | 7 |

| Когда (UTC) | Сеть | Действие | Транзакция |
|---|---|---|---|
| 2026-12-05 14:21 | base | Agent certificate issued | [0xcae654…053f64](https://basescan.org/tx/0xcae65401648ba7326388be4cda10f35c23d5bcbb9b60e8b0a267bad9fc053f64) |
| 2026-12-05 14:19 | base | Master Certificate issued | [0xf1256f…0ebab7](https://basescan.org/tx/0xf1256f597c1d84391a81dcb94cd5eac5e9c48ae7759ceac8660bc750700ebab7) |
| 2026-12-05 12:30 | base | Master Certificate issued | [0x60da41…57f41a](https://basescan.org/tx/0x60da41c236576cc8fabe93691e74d90ee1f1bc37b001666ea838737a8057f41a) |
| 2026-12-05 12:26 | base | Issuer accredited | [0x3becc0…2aa7e4](https://basescan.org/tx/0x3becc040be61b2b23c291a201ce7da152d7076eb61ddcd4e9e3a46b4b52aa7e4) |
| 2026-12-05 12:10 | base | Agent certificate issued | [0xd8a4fd…020bf8](https://basescan.org/tx/0xd8a4fd68c6c04b1f20ae3626331eed380972ef74bcc4f7c8c2ed77bed0020bf8) |
| 2026-12-05 11:46 | base | Master Certificate issued | [0x49f05f…aaf1aa](https://basescan.org/tx/0x49f05f082628a705dddcd88787bfde270807a03e7cb22e8c12144a6e76aaf1aa) |
| 2026-12-05 11:45 | base | Issuer accredited | [0x368556…de6f2d](https://basescan.org/tx/0x3685564ec9936dd19f80ff17629870f611201894d1112c3d9db94f29eede6f2d) |
| 2026-12-05 04:45 | ethereum | ENS name registered: licensr.eth | [0xe2a101…1ba791](https://etherscan.io/tx/0xe2a10134a3ac629a59594141b8966595aea9d2b9e102e6306a40251ba41ba791) |
| 2026-12-05 02:38 | base | Agent certificate issued | [0x5eda9c…a3f9c9](https://basescan.org/tx/0x5eda9c424e013cb669dd346b0b43df44e94c3754ae891d38985c691ae6a3f9c9) |
| 2026-12-05 02:38 | base | Master Certificate issued | [0xbbbfd1…5d1367](https://basescan.org/tx/0xbbbfd10a5c04a46b8d41d79fe051750ae04de54f4829a9f8e94f2db8215d1367) |
| 2026-12-05 02:38 | base | Issuer accredited | [0x2500ed…dfdd62](https://basescan.org/tx/0x2500ed2cbb872970afa62ea577696eaec232f22edaccbe3edb9bebc08bdfdd62) |
| 2026-12-04 22:11 | base | Accreditation revoked | [0x481cd7…356514](https://basescan.org/tx/0x481cd7a90be53596f3fb61b44ea0d92d342fb0e2e3915754f24fd5d675356514) |
| 2026-12-04 22:11 | base | Agent certificate issued | [0x622d13…f3a45b](https://basescan.org/tx/0x622d13068f4c2826aab3fe9acd4b5e29fe1692373a5aec40717f0b58bbf3a45b) |
| 2026-12-04 22:11 | base | Agent certificate revoked | [0x7ce5c7…cb4a23](https://basescan.org/tx/0x7ce5c7547cb46a2d2bb7deef0d93ed954253b296d9b1bac0ac6c3272a1cb4a23) |
| 2026-12-04 22:11 | base | Agent certificate issued | [0xc7c81a…6270f2](https://basescan.org/tx/0xc7c81a8de6c8fb414056092244af166cfca7ccdecaa545fb31726e3b926270f2) |
| 2026-12-04 22:11 | base | Agent certificate issued | [0xdccb3f…9d6bcf](https://basescan.org/tx/0xdccb3ff8939b9ad94f4c90e6faf973d5f08ae65bebf0006b17869f187e9d6bcf) |
| 2026-12-04 22:11 | base | Master Certificate issued | [0x13ed34…69c550](https://basescan.org/tx/0x13ed34e588683a8bf9433879b2d0e4b47fa334fab5518b30707da1e97e69c550) |
| 2026-12-04 22:11 | base | Issuer accredited | [0x91fbbb…f26c03](https://basescan.org/tx/0x91fbbb35561ac82638abcee6eba90e8597f7007c6f79c2149a7988cb6cf26c03) |
| 2026-12-04 22:10 | base | Agent certificate issued | [0x0bda65…33d73a](https://basescan.org/tx/0x0bda6560f0f0e7d91ce33a8c3791dd236b87b237c0fb02f59f2e57f1d333d73a) |
| 2026-12-04 22:10 | base | Master Certificate issued | [0xcb266a…243f3a](https://basescan.org/tx/0xcb266a19fa2f3a4cb0670c6813b3cfbeca2c2932adae70e479d346fb5d243f3a) |
| 2026-12-04 22:10 | base | Issuer accredited | [0xb683d2…c59c4f](https://basescan.org/tx/0xb683d2046aa23a824e615bb0247d9eb5ee8202a5e621fd6b62a931d64bc59c4f) |
| 2026-12-04 22:10 | base | Issuer accredited | [0xac7905…08c47b](https://basescan.org/tx/0xac7905762948538ff7f2c7882f6f81c28bf227bed1086ecc775f546af908c47b) |
| 2026-12-04 20:14 | base | Agent certificate revoked | [0x5ddc32…e3a16e](https://basescan.org/tx/0x5ddc3218d715bde8a835663bdee6c63f3dccf30d7c0fcd2e4d01c063b0e3a16e) |
| 2026-12-04 20:12 | base | Agent certificate issued | [0x8e5d7c…4a5096](https://basescan.org/tx/0x8e5d7caf27fe91c91bb96955cf121a4c2cd16ad71427c38025b95180404a5096) |
| 2026-12-04 20:11 | base | Master Certificate issued | [0xa1de6f…c6fe33](https://basescan.org/tx/0xa1de6fc04e7bcbf57f9cc1a74fecb92278a929cbba1ef686ae5ccf00e3c6fe33) |
| 2026-12-04 20:10 | base | Issuer accredited | [0x4c0c24…9737f3](https://basescan.org/tx/0x4c0c24be3ac3506812ec2d57d2899feabb334dacf57e6cbbeaf35054b49737f3) |
| 2026-12-04 20:02 | base | Agent certificate issued | [0x001a89…ab8755](https://basescan.org/tx/0x001a89fc9f23f0f466bbc80d34f4d0646433afe7969e6e868bdd05c472ab8755) |
| 2026-12-04 20:02 | base | Master Certificate issued | [0xa96636…8a9636](https://basescan.org/tx/0xa9663619c96c129ed935874a95f83728fa9b8a55531f92c628ddf216918a9636) |
| 2026-12-04 20:02 | base | Issuer accredited | [0xa6936f…ce93c9](https://basescan.org/tx/0xa6936fdaa877f4eaa46af56390144b46828a67a543041b00b871db38cece93c9) |
| 2026-12-04 19:51 | base | Agent certificate issued | [0xc0d6ea…0171eb](https://basescan.org/tx/0xc0d6ea8b4fba74a48edbe01f3b087a075f0ae9cd7ef8eea3750fc5b1880171eb) |
| 2026-12-04 19:51 | base | Master Certificate issued | [0x8839c6…66ffa4](https://basescan.org/tx/0x8839c6a81bacd800a155d3bf188661146dc79ae8d732ee63bd89187d0866ffa4) |
| 2026-12-04 19:51 | base | Issuer accredited | [0x3a324b…20d4dd](https://basescan.org/tx/0x3a324b08b8506371406c0e9f0d952629cabcf2afc41ba65e4b9220839320d4dd) |
| 2026-12-04 19:49 | base | Schema registered: Agent Certificate | [0x5f636d…ead842](https://basescan.org/tx/0x5f636d07889fd2c834e3f3c8df242bd2a3831bb341be33170a2e30504aead842) |
| 2026-12-04 19:49 | base | Schema registered: Master Certificate | [0x9f8b1c…206faa](https://basescan.org/tx/0x9f8b1c3c8ce06d6617da5d25ebd6042cb4ad945b52a166fdbf5cc3fd33206faa) |
| 2026-12-04 19:28 | base | Issuer accredited | [0x817ebb…a78837](https://basescan.org/tx/0x817ebb4b7ccc39dd6c68bed6b99ee5bded54c7bfbdc23ed46b45f06ae6a78837) |
| 2026-12-04 19:02 | base | Accreditation revoked | [0x256f5e…6ec75d](https://basescan.org/tx/0x256f5e10be5f49b9af0be0e1173f11da60f48ecf6b0a5d130b256364fc6ec75d) |
| 2026-12-04 19:01 | base | Issuer accredited | [0x6468a8…a33d96](https://basescan.org/tx/0x6468a87f68753ea201dde43c259ea10274dfcf208afd2fd4586e1133f7a33d96) |
| 2026-12-04 19:01 | base | Issuer accredited | [0x55530a…ad83d6](https://basescan.org/tx/0x55530a25df48ec117eafd9736b6b91c8d0165da94e4da20ea6b0acd4dfad83d6) |
| 2026-12-04 19:01 | base | Accreditation revoked | [0xd4db94…3af984](https://basescan.org/tx/0xd4db941f4c12b2acebf2bb4ccac6a99449faadcc4e459cab6f691abf1d3af984) |
| 2026-12-04 19:00 | base | Issuer accredited | [0x3b2bdb…dd998d](https://basescan.org/tx/0x3b2bdbbd8809f08596ffe2b60671f3b8236d1faaa25ffc83cf75f9d811dd998d) |
| 2026-12-04 19:00 | base | Issuer accredited | [0x1e911b…79ebc3](https://basescan.org/tx/0x1e911b12a7ab0f1957e899dded194aeb37b297b9b9d2c6c7ce40f7c30979ebc3) |
| 2026-12-04 19:00 | base | Accreditation revoked | [0xe8c084…aae09f](https://basescan.org/tx/0xe8c084b65392f432f1b4985931110f8488d8544f876bbcd86e8fca0e5daae09f) |
| 2026-12-04 18:59 | base | Issuer accredited | [0x4fe642…d965eb](https://basescan.org/tx/0x4fe6428ac4081d48eccfb78348592eec22d0b506ed0611243ce159e82bd965eb) |
| 2026-12-04 18:59 | base | Issuer accredited | [0x0c0c0f…6e1b36](https://basescan.org/tx/0x0c0c0fb4dcd1ac5fcdf3fd11ee305bd0464b9c7135599e0f1bcf0a52846e1b36) |
| 2026-12-04 18:59 | base | Issuer accredited | [0xf7d307…771123](https://basescan.org/tx/0xf7d30761182a5ea869d1c98a9eb32b1c5b4252ce447a5181c941793dea771123) |
| 2026-12-04 18:58 | base | Accreditation revoked | [0x9f8ffe…b81aef](https://basescan.org/tx/0x9f8ffe0d3169fdcb3353fab165a13f9f423f3848457308a3df30bff461b81aef) |
| 2026-12-04 18:57 | base | Issuer accredited | [0x5e4ed2…1129b3](https://basescan.org/tx/0x5e4ed2b4bff85531c352bf2b2f9794438fb1bff7945d6ee13e11597d661129b3) |
| 2026-12-04 18:57 | base | Issuer accredited | [0xedc878…e2d5ac](https://basescan.org/tx/0xedc878e67d4bfa3cf5fa5409cce26b6f308f220a4100cf379d8c2d7b8ae2d5ac) |
| 2026-12-04 18:57 | base | Schema registered: Issuer Accreditation | [0x987a7f…a57ddd](https://basescan.org/tx/0x987a7f76bed99804186ed8fdc9b58566cea4010dfc69f4d5435c60b392a57ddd) |
<!-- onchain:end -->

## Структура

```text
AGENTS.md / PROJECT-ENTRYPOINT.md  правила и карта чтения
PROJECT-REGISTRY.md               подтверждённые внешние маршруты
internal/
  STATE.md                       производная сводка с источниками
  notes/                         daily, ideas, research, attachments, done
  wiki/
    product/                     overview, glossary, features, journeys
    design/                      foundations, components, patterns
    architecture/                устройство, контракты, технический справочник
    stories/                     конкретные изменения и критерии
    decisions/                   продуктовые решения и ADR
    releases/                    версия, среда и доказательства выпуска
    processes/                   процедуры разработки, проверки и эксплуатации
public/                          только отдельно подготовленная клиентская документация
scripts/                         проверка, каталог и безопасное внедрение
tests/                           проверки инструментов
```

Один оригинал на правило. Feature описывает поведение, Journey связывает шаги,
Design — общие компоненты и взаимодействия, Architecture — устройство,
Processes — порядок работы. Структура заполняется по потребности, без выдуманных
Features, владельцев, backlog или release evidence. Обзор продукта оставлен draft.

## Что взято из Genter

Атомарные требования с ID, Given/When/Then, ссылки тестов на правила, открытые
вопросы рядом с темой, связь с кодом, двусторонний аудит и учёт потерь при переносе.
Точный формат и границы — [Documentation](internal/wiki/processes/documentation.md).
Модель согласования, реализации, среды и проверенного выпуска сохранена.

## Проверки

Python 3.10+, без дополнительных пакетов:

```sh
python3 scripts/docs_check.py check --template
python3 -m unittest discover -s tests -v
python3 scripts/docs_check.py catalog
```

В заполненном проекте check запускается без `--template`.
CI выбирает режим по незаполненному PROJECT_SLUG в registry.
Структурная проверка не подтверждает фактическое содержание.
Индексы вопросов, проверка отдельных ID требований и отчёт покрытия тестами
пока не реализованы: V3 фиксирует их формат для следующего этапа.

## Внедрение

Manifest содержит `standard_version: 3`; конфликты adoption попадают в
`.project-os/proposals/v3/`. Существующие файлы и проектные правила не перезаписываются.
Сохранены 16 совместимых placeholders bootstrap fill. При переходе с v2
следуй [Adoption](internal/wiki/processes/adoption.md), включая сопоставление старых путей.
Настройки Obsidian не мигрируют автоматически. Шаблон не подключает сервисы,
не публикует public/ и не изменяет инфраструктуру.
