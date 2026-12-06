---
schema_version: 2
id: "STORY-0004"
project: "licensr"
kind: "story"
title: "ENS-имена эмитентов и агентов и проверка сертификата по имени"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-06"
verified_at: null
sources: ["internal/wiki/product/features/feat-0004-certificate-consumption.md", "internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/architecture/technical-context.md", "internal/wiki/architecture/contracts/certification-api.md", "internal/wiki/stories/story-0002-agent-binding.md", "internal/notes/research/agent-spending-assessment-research.md", "internal/notes/daily/2026-12-04/youtube-r5LvGGjNU3w.md", "internal/notes/ideas/paid-ens-name-on-issuance.md", "internal/wiki/stories/story-0006-erc8004-agent-card.md", "https://docs.ens.domains/ensv2/subnames/", "https://docs.ens.domains/ensv2/eth-registrar/", "https://docs.ens.domains/ensv2/verifiable-factory", "https://docs.ens.domains/ensv2/permissioned-resolver"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0004", "FEAT-0003"]
primary_feature: "FEAT-0004"
feature_exemption: null
delivery_status: "in_progress"
linear_issues: []
execution_synced_at: null
release_ids: ["REL-0008"]
related_ids: ["STORY-0001", "STORY-0002", "STORY-0003", "STORY-0005", "STORY-0006", "FEAT-0005", "FEAT-0006", "DOC-0002", "DOC-0004", "DOC-0005", "DOC-0007", "DOC-0008", "NOTE-0018"]
---

# ENS-имена эмитентов и агентов и проверка сертификата по имени

Черновик уточнений к [редакции, согласованной в PR №19](https://github.com/irvinGoVibe/LICENSR/pull/19).

## Цель и основание
Акцептор сейчас проверяет сертификат только по UID в EAS. UID неудобен людям и агентам:
его не найти по имени, не видно, кто эмитент. Нужно, чтобы у эмитента было ENS-имя, а сертифицированный
агент **по желанию** получал имя при выдаче сертификата, и акцептор проверял сертификат **по имени**: имя → сертификат → цепочка
в EAS → действителен, отозван, истёк или не совпадает.

ENS здесь не украшение, а точка входа в проверку. Имя эмитента отвечает на вопрос «кто
выпустил и аккредитован ли он» ([отзыв менторов 05.12](../../notes/daily/2026-12-05/ethglobal-project-feedback-session.md)).
Статус сертификата ENS не хранит: он всегда берётся из EAS, поэтому отзыв не требует
записи в ENS ([исследование](../../notes/research/agent-spending-assessment-research.md)).

Вторая цель — приз ETHGlobal Agentic Markets «ENS: Best Integration of AI Agents with ENSv2»,
срок сдачи 06.12.2026 17:00 UTC. Условия (дословно):
- It should be obvious how ENS improves your agent's identity or discoverability, not just a cosmetic add-on.
- Your agents' names must be registered on Sepolia or Mainnet and resolve, with bonus points for Mainnet.
- Demo must be functional (no hard-coded values).
- Submit with a link to a working live demo, as a video alone won't qualify.

## Сейчас → требуется
- **Имена.** Сейчас: ENS нет ни в коде, ни в схемах; STORY-0001 вынесла ENS за рамки.
  Требуется: имя Licensr, имена эмитентов и агентов в ENS mainnet с записями, указывающими на
  аккредитацию и сертификат.
- **Проверка.** Сейчас: `GET /certificates/:uid/verify` по UID. Требуется: публичная проверка
  по ENS-имени, которая сверяет записи ENS с агентом, эмитентом и аккредитацией из EAS.
- **Публичная страница.** Требуется отдельная `/verify` для поиска сертификата по ENS-имени или адресу кошелька. Результат оформляется как сертификат с критериями аттестации и ссылками на записи в сети.

## Scope

**In:**
- Имя `licensr.eth` в ENS mainnet; поддомены эмитента и агентов.
- Имена эмитента и агента публикуются автоматически при выпуске Agent Certificate. Метку эмитента передаёт блок выпуска пайплайна в поле `issuerName` запроса `POST /agent-certificates`. Метка агента берётся из `name` его карточки ERC-8004 ([STORY-0006](story-0006-erc8004-agent-card.md)).
- `POST /names` остаётся admin-методом для ручной выдачи и повтора.
- Admin-метод `PUT /agents/:tokenId/name` заменяет ENS-имя агента по токену ERC-8004: записи старого имени переносятся на новое, старое отвязывается. Сертификаты и EAS не затрагиваются. См. «Замена имени агента по токену».
- Регистрация `licensr.eth`, резолвер и ручные записи — скриптом `scripts/ens-publish.ts`.
- Метод `GET /names/:name/verify` в `services/certification/`.
- Отдельная публичная страница `/verify`. Поиск по ENS использует новый метод проверки по имени. Поиск по адресу использует список UID по ключу предъявления и проверку выбранного UID.
- README, `FEEDBACK.md` для ENS, живая ссылка, кусок видео.

**Out:**
- Изменение схем EAS (имя в сертификат не пишется; связь только из ENS в EAS).
- ENSIP-25 (связь с ERC-8004), ENSIP-31 (предпочтения оплаты), Enhanced Access Control — возможные следующие шаги.
- Обязательное имя для каждого сертификата; удаление имени при отзыве.
- Имя агента в манифесте: манифест описывает поведение, его хеш — версия агента ([DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md), [STORY-0005](story-0005-manifest-publication.md)). Переименование не должно требовать новой аттестации.
- Регистрация имён эмитентов на их собственных доменах.
- Изменение `/stand`.
- Платная выдача имён через x402. [NOTE-0018](../../notes/ideas/paid-ens-name-on-issuance.md) хранит предложение по оплате.

## Что используем из соседних документов

- [STORY-0002](story-0002-agent-binding.md) закрепляет ключ предъявления в `recipient` и версию агента в `codeDigest`. Сверка ENS использует этот ключ. Доказательство владения ключом в конкретном запросе остаётся в [контракте подписанного предъявления](../architecture/contracts/presentation-signatures.md), а решение о допуске принимает акцептор по [FEAT-0004](../product/features/feat-0004-certificate-consumption.md).
- [FEAT-0005](../product/features/feat-0005-agent-discovery.md) описывает карточку, endpoint и поиск через MCP. Позже каталог сможет показать ENS-имя рядом с проверяемым UID. Запись ENSIP-26 `agent-endpoint[...]` даёт заявленный адрес для обнаружения. Владение endpoint и его соответствие аттестованной версии она не подтверждает. [Исследование ENS](../../notes/research/agent-spending-assessment-research.md#ens-даёт-адрес-получателя-но-не-доказывает-что-endpoint-принадлежит-имени)
- [FEAT-0006](../product/features/feat-0006-post-issuance-monitoring.md) описывает сигналы и контроль после выдачи. Для ENS-демо достаточно существующего отзыва эмитентом в EAS. [STORY-0003](story-0003-spend-guard-module.md) может дать доказательства для отдельной аттестации агента на траты. Проверка по имени работает с любым действующим Agent Certificate подходящей области.

## Решения для MVP и предлагаемые уточнения

| Тема | Решение |
|---|---|
| Сеть ENS | Ethereum mainnet (бонус приза). Сертификаты остаются в EAS на Base mainnet |
| Родительское имя | `licensr.eth` зарегистрировано 05.12.2026 на год. Владелец — кошелёк Licensr `0x05C15EA07dEf6a37C327A5a0C66CaE62FC376Cc0` (ключ `LICENSR_PRIVATE_KEY`). Резолвер — Permissioned Resolver `0x563E794b2e7F7b3A5968D95438CB9CAA5c770fe7`, все роли у того же ключа. На имени записан Base-адрес Licensr. Хеши транзакций — в разделе «Проверка» |
| Эмитент | `<эмитент>.licensr.eth`. Метку задаёт эмитент в блоке выпуска пайплайна, она приходит в `issuerName` запроса `POST /agent-certificates`. Если имени ещё нет, сервис публикует его при выпуске. Если имя уже указывает на этого эмитента и его аккредитацию, записи не меняются. Если имя занято другим адресом, имена не выдаются, сертификат выпускается |
| Агент | `<агент>.licensr.eth`. Метка — `name` карточки ERC-8004 по `agentId` сертификата: нижний регистр, символы кроме `a-z`, `0-9` и `-` заменяются на `-`, затем нормализация ENSIP-15. Имя выдаётся, если в запросе выпуска есть `issuerName`. Метка занята — имя не выдаётся, сертификат проверяется по UID |
| Поддомены | Набор записей для каждого полного имени в резолвере `licensr.eth` (wildcard, без отдельного токена). Адрес родительского имени публикуется на самом имени, чтобы свободные подимена не наследовали его из набора по умолчанию. Оплачивается газ записей. [ENSv2](https://docs.ens.domains/ensv2/subnames/) |
| Записи эмитента | `addr` для Base (coinType 2147492101) = ключ эмитента; text `io.licensr.accreditation` = UID Issuer Accreditation |
| Записи агента | `addr` для Base = ключ предъявления (`recipient` Agent Certificate); text `io.licensr.certificate` = UID Agent Certificate; text `io.licensr.issuer` = имя эмитента; text `io.licensr.agentId` = канонический ERC-8004 ID, если он указан в сертификате; ENSIP-26 `agent-endpoint[mcp]` или `[web]`, если у агента есть адрес |
| Кто пишет | Licensr ключом `LICENSR_PRIVATE_KEY` сразу после подтверждения Agent Certificate в EAS: сначала имя эмитента, затем имя агента. Сбой ENS не отменяет выпуск; ответ сообщает причину. Газ в Ethereum mainnet платит кошелёк Licensr. Параметры и отказы описаны в [контракте API](../architecture/contracts/certification-api.md#расширение-ens) |
| Чтение | `viem` (`getEnsText`, `getEnsAddress`) через ENS Universal Resolver и RPC Ethereum mainnet (`ETH_RPC_URL`) |
| Статус | Только из EAS через существующую проверку цепочки; ENS статус не хранит |

## Проверка по имени
`GET /names/:name/verify` (публичный). Предлагается нормализовать вход по ENSIP-15 и проверять только подимена Licensr. Этот предел соответствует области имён, которыми управляет Licensr.

1. Резолвит `io.licensr.certificate` и `addr` (Base) имени агента. Нет записи сертификата — `404 name_not_found`.
2. Проверяет цепочку сертификата существующей проверкой (`verify.ts`).
3. **[name-binds-agent]** `addr` имени агента равен `recipient` Agent Certificate, иначе `name_mismatch`.
4. **[name-binds-issuer]** Имя из `io.licensr.issuer` резолвится, его `addr` равен `attester` Agent Certificate, а `io.licensr.accreditation` — UID аккредитации из цепочки, иначе `name_mismatch`. Эту же сверку предлагается выполнить перед публикацией имени агента.
5. Ответ — ответ проверки по UID плюс `name`, `issuerName`, статус `name_mismatch` при несовпадении.

Никаких зашитых имён и адресов: всё берётся резолвом.

## Замена имени агента по токену

Admin-метод `PUT /agents/:tokenId/name` ([контракт](../architecture/contracts/certification-api.md#put-agentstokenidname--admin)) меняет ENS-имя агента. Он не читает и не меняет сертификаты в EAS: сертификаты принадлежат агенту и остаются действующими при любом имени. Первую выдачу имени по-прежнему выполняют выпуск сертификата и `POST /names`.

- **[agent-rename-no-eas]** Метод не читает и не пишет аттестации EAS. Статус сертификатов агента не зависит от результата метода.
- **[agent-rename-owner-bound]** Сервис сверяет Base-`addr` старого имени с `ownerOf(tokenId)` и `io.licensr.agentId` с запрошенным токеном в реестре ERC-8004 на Base. Имена с записью `io.licensr.accreditation` отклоняются. Если у старого имени ещё нет `io.licensr.agentId`, связь подтверждает запись Licensr с тегом `certification` и UID из `io.licensr.certificate` для этого токена в Reputation Registry ERC-8004 на Base. Историческая запись подходит и после её отзыва. При несовпадении или отсутствии подтверждения метод возвращает `422 previous_name_mismatch` без записи в ENS.
- **[agent-rename-copy-records]** Новое имя получает Base-`addr`, ссылку на сертификат, имя эмитента и опубликованные MCP/web endpoints старого имени. Сервис записывает канонический `io.licensr.agentId` из подтверждённого токена.
- **[agent-rename-new-name-free]** Новое имя должно лежать в пространстве Licensr, отличаться от старого и быть свободным. Проверки совпадают с `POST /names` (`normalizeSubname`, признак занятости записи в резолвере).
- **[agent-rename-old-unlinked]** После записи нового имени старое отвязывается в резолвере (`linkToRecord(имя, 0)`), чтобы перестать разрешаться. Возможность повторной выдачи старого имени требует сетевой проверки.
- **[agent-rename-order]** Новое имя записывается до отвязки старого. Если отвязка не удалась, новое имя остаётся рабочим, а ответ сообщает ошибку и оба имени.
- **[agent-rename-admin-only]** Метод доступен только по `Authorization: Bearer <ADMIN_TOKEN>`. Газ в Ethereum mainnet платит кошелёк Licensr.

## Зарезервированные метки агентов

**[agent-name-reserved]** Сервис проверяет точное совпадение метки после нормализации ENS. Один список применяется при автоматической выдаче имени, ручной выдаче и выборе нового имени при переименовании. Уже выданное имя можно использовать для проверки и указать как `previousName`, чтобы перейти на разрешённую метку.

В [`RESERVED_AGENT_LABELS`](../../../services/certification/src/ens.ts) внесён начальный список. Его выпуск зафиксирован в [REL-0008](../releases/rel-0008-ens-agent-names.md). Он включает служебные метки, нежелательные названия, короткие имена в резерве, названия AI-продуктов, брендов и Web3-проектов. Для отбора узнаваемых брендов использованы [Interbrand Best Global Brands 2026](https://interbrand.com/best-global-brands/global/) и [Kantar BrandZ 2026](https://www.kantar.com/inspiration/brands/most-valuable-global-brands-2026).

## Сценарии
1. Licensr зарегистрировал `licensr.eth`. Агент выпускает карточку ERC-8004 с именем. Пайплайн выпускает сертификат через `POST /agent-certificates` с меткой эмитента в `issuerName`. Licensr пишет в EAS, затем публикует имя эмитента (если его нет) и имя агента из карточки.
2. Акцептор вводит ENS-имя агента или адрес кошелька на `/verify`. Если у кошелька несколько сертификатов, он может выбрать нужный. Агент-клиент обращается к API.
3. Видит: эмитент `<эмитент>.licensr.eth`, аккредитован, сертификат действителен, оценки.
4. Эмитент отзывает сертификат в EAS; та же проверка по имени показывает `revoked` без изменений в ENS.

Для видео показать проверку на `/verify`: агент передаёт своё имя, акцептор находит сертификат и эмитента, открывает запись в EAS и видит результат повторной проверки после отзыва. [Сессия отзывов ETHGlobal](../../notes/daily/2026-12-05/ethglobal-project-feedback-session.md)

## Дизайн публичной проверки

[Интерактивный прототип, итерация 03](story-0004-ens-names/design/iteration-03/verify.html) открывается с примером. Рабочая страница начинает с пустого поля. Предыдущие макеты доступны для сравнения. [Итерация 02](story-0004-ens-names/design/iteration-02/verify.html) · [Итерация 01](story-0004-ens-names/design/iteration-01/verify.html)

- Одно поле принимает ENS-имя или полный EVM-адрес. Без ENS-имени заголовком карточки служит `agentId`. Если адрес даёт несколько записей, порядок берётся из индекса по времени выпуска, а пользователь может переключаться между ними. Статус каждого открытого сертификата берётся из проверки цепочки.
- Карточка на английском показывает статус, агента, ключ предъявления, эмитента, дату выдачи, срок действия и методологию. Ссылка по имени эмитента ведёт на его публичный адрес. В деталях доступны ссылки на Issuer Accreditation, Master Certificate и Agent Certificate, а также значения `scope`, `assessmentHash`, `codeDigest` и `reportHash` со ссылками на записи, где они опубликованы.
- **[assessment-from-eas]** Строки Assessment results выровнены по левому краю. Список и подписи строятся из `criteria` Master Certificate, значения берутся из `results` Agent Certificate по совпадающему `key`. При отсутствии `title` используется ключ. Порог и максимум показываются, когда они заданы. Ссылки на Master Certificate и Agent Certificate видны над раскрывающимся JSON. Поля верхнего уровня интерфейса на английском, значения из EAS сохраняются как опубликованы эмитентом.
- UID открывает запись в EAS Explorer. Хеш выдачи открывает транзакцию в Basescan. Дата выдачи и хеш берутся из данных найденной аттестации и индексатора Base соответственно. Если индексатор ещё не вернул хеш, страница сохраняет результат проверки и показывает доступную ссылку в EAS.
- Отдельные состояния для загрузки, неверного ввода, отсутствия сертификатов, недоступности сети, отзыва, истечения срока и несовпадения привязки. Результат и ссылки доступны с клавиатуры и на узком экране.

- **[certificate-work-history]** Под карточкой предусмотрена история работ, привязанная к UID выбранного сертификата. Четыре показателя и источники описаны в [FEAT-0006](../product/features/feat-0006-post-issuance-monitoring.md#планируемая-история-работ-по-сертификату). В макете используются примеры. Реальные показатели зависят от регистрации схем и индексации подтверждённых событий.

## Критерии приёмки
- [ ] **[ac-names-resolve]** Дано: имена опубликованы в ENS mainnet. Когда клиент резолвит `licensr.eth`, он получает Base-адрес аккредитатора. Имена эмитента и агента возвращают свои Base-адреса и text-записи из таблицы решений.
- [ ] **[ac-names-on-issue]** Дано: у агента карточка ERC-8004 с `name` `Relay`, у эмитента действующая аккредитация. Когда пайплайн вызывает `POST /agent-certificates` с `issuerName: "evallens"`, после подтверждения в EAS `evallens.licensr.eth` и `relay.licensr.eth` резолвятся с записями из таблицы решений, а ответ содержит оба имени и хеши ENS-транзакций.
- [ ] **[ac-issuer-name-reused]** Дано: `evallens.licensr.eth` уже указывает на этого эмитента. Когда он выпускает следующий сертификат с тем же `issuerName`, записи эмитента не переписываются, публикуется только имя агента.
- [ ] **[ac-name-skipped]** Дано: метка агента или эмитента занята другим адресом, или в запросе нет `issuerName`. Когда выпускают сертификат, он выпускается в EAS, имя агента не выдаётся, ответ сообщает причину. Сертификат проверяется по UID.
- [ ] **[ac-name-concurrent-issue]** Дано: два действительных сертификата. Когда два запроса пытаются занять одну метку, только один получает имя. ENS возвращает полный набор записей выданного имени, а второй запрос не перезаписывает эти записи.
- [ ] **[ac-verify-by-name-valid]** Дано: у агента действительный сертификат. Когда вызывают `GET /names/<агент>.licensr.eth/verify`, ответ — `valid`, с `name`, `issuerName` и той же цепочкой, что проверка по UID. Проверяет `FEAT-0004/check-applicability`.
- [ ] **[ac-verify-by-name-revoked]** Дано: сертификат отозван в EAS, записи ENS не менялись. Когда вызывают проверку по имени, ответ — `revoked`.
- [ ] **[ac-agent-mismatch]** Дано: `addr` имени агента не равен `recipient` сертификата. Когда вызывают проверку по имени, ответ — `name_mismatch`. Проверяет `STORY-0004/name-binds-agent`.
- [ ] **[ac-issuer-mismatch]** Дано: `addr` имени эмитента не равен `attester` сертификата. Когда вызывают проверку по имени, ответ — `name_mismatch`. Проверяет `STORY-0004/name-binds-issuer`.
- [ ] **[ac-accreditation-mismatch]** Дано: имя эмитента правильно указывает на ключ, но содержит другой UID аккредитации. Когда проверяют имя агента, результат — `name_mismatch`. Когда запрашивают публикацию имени с тем же эмитентом, сервис отклоняет запрос до записи в ENS. Проверяет `STORY-0004/name-binds-issuer`.
- [ ] **[ac-outside-namespace]** Дано: ENS-имя вне пространства Licensr. Когда проверяют это имя через публичный метод Licensr, сервис возвращает `400 invalid_request`.
- [ ] **[ac-ens-unavailable]** Дано: RPC ENS недоступен. Когда проверяют имя агента, API возвращает `502 chain_unavailable`, а `/verify` сообщает, что проверка временно недоступна. Когда запрашивают выдачу имени при недоступном чтении ENS, сервис не отправляет транзакцию.
- [ ] **[ac-name-not-found]** Дано: у имени нет записи `io.licensr.certificate`. Когда вызывают проверку, ответ — `404 name_not_found`.
- [ ] **[ac-agent-name-reserved]** Зарезервированная метка в любом регистре не выдаётся при выпуске сертификата, при `POST /names` или как новое имя в `PUT /agents/:tokenId/name`. Сертификат выпускается как обычно. Ручные методы возвращают `409 name_reserved`. Уже выданное имя можно заменить на разрешённое. Проверяет `STORY-0004/agent-name-reserved`.
- [ ] **[ac-agent-rename-ok]** Дано: у агента с токеном `42` есть имя `relay.licensr.eth` с `io.licensr.agentId` для токена `42`, его `addr` равен `ownerOf(42)`. Когда админ вызывает `PUT /agents/42/name` с `name: "relay-2.licensr.eth"` и `previousName: "relay.licensr.eth"`, `relay-2.licensr.eth` резолвится с теми же записями, `relay.licensr.eth` больше не разрешается, ответ `200` содержит оба имени и хеши транзакций. Проверка по новому имени возвращает тот же статус сертификата, что раньше по старому. Проверяет `STORY-0004/agent-rename-copy-records` и `STORY-0004/agent-rename-old-unlinked`.
- [ ] **[ac-agent-rename-eas-untouched]** Дано: у агента два действующих сертификата. Когда имя заменено, число обращений к записи в EAS равно нулю, а оба сертификата остаются `valid` при проверке по UID. Проверяет `STORY-0004/agent-rename-no-eas`.
- [ ] **[ac-agent-rename-taken]** Дано: новое имя занято. Когда админ вызывает метод, ответ `409 name_taken`, записи обоих имён не меняются. Проверяет `STORY-0004/agent-rename-new-name-free`.
- [ ] **[ac-agent-rename-foreign]** Дано: `addr` старого имени не равен `ownerOf(tokenId)`. Когда админ вызывает метод, ответ `422 previous_name_mismatch`, ничего не записано. Проверяет `STORY-0004/agent-rename-owner-bound`.
- [ ] **[ac-agent-rename-token]** Дано: у одного владельца два токена либо есть имя эмитента на том же адресе. Имя второго токена и имя эмитента нельзя переименовать запросом для первого токена. Ответ `422 previous_name_mismatch`, без записи в ENS. Проверяет `STORY-0004/agent-rename-owner-bound`.
- [ ] **[ac-agent-rename-legacy]** Дано: у старого имени агента есть UID сертификата и ещё нет `io.licensr.agentId`. При записи Licensr о сертификации именно этого токена, включая отозванную, перенесённое имя получает `io.licensr.agentId` без обращения в EAS. Если записи для этого токена нет или явная привязка указывает на другой токен, ответ `422 previous_name_mismatch` без записи в ENS. Проверяет `STORY-0004/agent-rename-owner-bound`.
- [ ] **[ac-agent-rename-bad-input]** Дано: токен не зарегистрирован, имена вне пространства Licensr, `name` равно `previousName` или у старого имени нет записей. Когда админ вызывает метод, ответ `404 not_found`, `400 invalid_request` или `404 name_not_found` соответственно, ENS не меняется.
- [ ] **[ac-agent-rename-unlink-failed]** Дано: запись нового имени подтверждена, отвязка старого завершилась ошибкой. Когда админ вызывает метод, новое имя резолвится, ответ сообщает ошибку и оба имени, повтор того же запроса завершает отвязку. Проверяет `STORY-0004/agent-rename-order`.
- [ ] **[ac-agent-rename-admin-only]** Дано: запрос без админ-токена. Когда он вызывает метод, ответ `401 unauthorized`, ENS не читается и не пишется. Проверяет `STORY-0004/agent-rename-admin-only`.
- [ ] **[ac-agent-rename-ens-unavailable]** Дано: RPC Ethereum недоступен или запись отключена. Когда админ вызывает метод, ответ `502 chain_unavailable` или `503 ens_unavailable`, транзакция не отправляется.
- [ ] **[ac-public-verify]** Дано: сертификат с ENS-именем. Когда акцептор открывает `/verify` без токена и находит сертификат по имени или по адресу, карточка показывает актуальный статус и критерии, а ссылки открывают запись и транзакцию выдачи этого сертификата. Если у кошелька несколько сертификатов, выбор другого сертификата меняет данные и ссылки.
- [ ] **[ac-issuer-by-name]** При поиске по ENS-имени эмитента `/verify` показывает привязанную аккредитацию и историю выпущенных сертификатов Licensr, включая отозванные и истёкшие. Сертификаты агентов сгруппированы по Master Certificate, и из списка открывается карточка каждого сертификата.
- [ ] **[ac-assessment-programme]** В профиле эмитента раскрывается программа каждого Master Certificate с критериями и порогами. Если у Licensr есть описание методики, совпадающее с хешем Master Certificate, условия прохождения и правила оценки видны также в карточке Agent Certificate.
- [ ] **[ac-eas-assessment]** Дано: у Master Certificate произвольный набор критериев в рамках схемы, а ключи `results` записаны в другом порядке. Когда открывают карточку, оценки привязаны к критериям по ключу. Можно раскрыть оба JSON и открыть исходные записи EAS. Проверяет `STORY-0004/assessment-from-eas`.
- [ ] **[ac-submission]** README описывает имена, записи и проверку по имени со ссылками на ENS App и транзакции. В репо есть `FEEDBACK.md`. В заявку входят живая ссылка на `/verify` и [общее видео проекта на 2–4 минуты](https://ethglobal.com/events/agenticmarkets/info/details) с проверкой по имени.

`ac-public-verify` заменяет `ac-stand` по запросу перенести проверку на отдельную публичную страницу.

## Техническое влияние
- `services/certification/src/ens.ts` — резолв, сверка и публикация. `api.ts` — публикация имён после подтверждения выпуска в `POST /agent-certificates`, поле `issuerName`, методы `POST /names` и `GET /names/:name/verify`. `/verify` — отдельный публичный маршрут сертификата.
- Метка агента читается из карточки ERC-8004 через `tokenURI` (`src/erc8004.ts`).
- `PUT /agents/:tokenId/name` в `api.ts` использует `registry().ownerOf`, `ens.read` и, для старых имён без `io.licensr.agentId`, чтение Reputation Registry через `erc8004.ts`. Перенос и отвязку выполняет `ens.ts`. Резолвер уже даёт `ROLE_LINK` ключу Licensr при развёртывании.
- `scripts/ens-publish.ts` — `resolver` (Permissioned Resolver через `VerifiableFactory`), `commit`, `register`, `root`, `issuer` ключом Licensr в mainnet.
- Новая переменная `ETH_RPC_URL`; газ записей в Ethereum mainnet платит кошелёк Licensr.
- Адреса контрактов ENSv2 берутся из официальной документации; ENSv2 в mainnet с 27.10.2026.

## Влияние на документацию
- [Контракт API](../architecture/contracts/certification-api.md): поле `issuerName` и блок `ens` в выпуске, методы `POST /names` и `GET /names/:name/verify`, статус `name_mismatch`, `404 name_not_found`.
- Контракт API: раздел `PUT /agents/:tokenId/name` (добавлен в этом черновике), ошибки `previous_name_mismatch`, `name_taken`.
- [deployment](../architecture/deployment.md): `ETH_RPC_URL`, владелец и резолвер `licensr.eth`, ETH в mainnet на газ.
- [Технический контекст](../architecture/technical-context.md): ENS — точка входа проверки, ключи записей.
- [Глоссарий](../product/glossary.md): заменить заглушку `io.evallens.certificate.*` ключами `io.licensr.*`.
- [FEAT-0004](../product/features/feat-0004-certificate-consumption.md): ссылка на Story в «Реализации».

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
Реализация проверена локально на тестовых адаптерах EAS и ENS. Успешная выдача по API, отзыв, сверка адресов и аккредитации, занятая метка и ошибки проверяются в [names.test.ts](../../../services/certification/test/names.test.ts). Сетевой сценарий с настоящей записью ENS ещё не пройден.

Регистрация `licensr.eth` в Ethereum mainnet, 05.12.2026, ключ Licensr, 8 USDC за 365 дней:

| Шаг | Транзакция |
|---|---|
| Permissioned Resolver | [0x62e6…508a](https://etherscan.io/tx/0x62e68d8cbb651c09e9ff75cd1495b4bf10f592fd8c7ddd3d058164583ba9508a) |
| commit | [0xcfc0…128c](https://etherscan.io/tx/0xcfc049e59a4c39990e2cffee245358430b85432fee6e686406171a25e2ca128c) |
| approve USDC | [0xfc25…c0d1](https://etherscan.io/tx/0xfc2536517e918f7eb1904029c100740c9eaaad839333bc52f40cd85ef4a0c0d1) |
| register | [0xe2a1…a791](https://etherscan.io/tx/0xe2a10134a3ac629a59594141b8966595aea9d2b9e102e6306a40251ba41ba791) |
| Base-адрес на `licensr.eth` | [0xa5b9…8057](https://etherscan.io/tx/0xa5b94e8a8b78fd803c7887e47b63ac8cc480384a66d346cdd7c171b2ce928057) |

Чтение после записи: владелец в ETH Registry и Base-адрес через Universal Resolver равны `0x05C1…6Cc0`, `isAvailable("licensr")` = `false`.

Unit-тесты сверки — `vitest` с фейковым резолвером и фейковым EAS.
Сквозной сценарий — реальные имена в ENS mainnet и сертификаты в Base mainnet.

| AC | Локально | Mainnet | Evidence |
|---|---|---|---|
| STORY-0004/ac-names-resolve | — | partial | `licensr.eth` резолвится в Base-адрес Licensr (проверено чтением 05.12.2026). Имена эмитента и агента ещё не опубликованы |
| STORY-0004/ac-names-on-issue | pass | not_run | `api.test.ts`: метка эмитента и имя карточки `Relay Bot` → `relay-bot.licensr.eth`, две записи |
| STORY-0004/ac-issuer-name-reused | pass | — | `api.test.ts`: совпавшее имя эмитента не переписывается, одна транзакция |
| STORY-0004/ac-name-skipped | pass | — | `api.test.ts`: занятое имя эмитента и запрос без `issuerName` — сертификат выпущен, имён нет |
| STORY-0004/ac-name-concurrent-issue | not_run | — | — |
| STORY-0004/ac-verify-by-name-valid | not_run | not_run | — |
| STORY-0004/ac-verify-by-name-revoked | not_run | not_run | — |
| STORY-0004/ac-agent-mismatch | not_run | — | — |
| STORY-0004/ac-issuer-mismatch | not_run | — | — |
| STORY-0004/ac-accreditation-mismatch | not_run | — | — |
| STORY-0004/ac-outside-namespace | not_run | — | — |
| STORY-0004/ac-ens-unavailable | not_run | — | — |
| STORY-0004/ac-name-not-found | not_run | not_run | — |
| STORY-0004/ac-agent-name-reserved | pass | partial | Ручные отказы `409` проверены в [REL-0008](../releases/rel-0008-ens-agent-names.md). Автоматическая выдача проверена локальным тестом |
| STORY-0004/ac-agent-rename-ok | pass | not_run | `agent-name.test.ts`, `names.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-eas-untouched | not_run | — | — |
| STORY-0004/ac-agent-rename-taken | pass | — | `agent-name.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-foreign | pass | — | `agent-name.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-token | pass | not_run | `agent-name.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-legacy | pass | not_run | `agent-name.test.ts`, `chain.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-bad-input | pass | — | `agent-name.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-unlink-failed | pass | — | `agent-name.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-admin-only | pass | — | `agent-name.test.ts`, локально 06.12.2026 |
| STORY-0004/ac-agent-rename-ens-unavailable | not_run | — | — |
| STORY-0004/ac-public-verify | — | not_run | Есть дизайн-прототип |
| STORY-0004/ac-eas-assessment | — | not_run | В Chrome проверены строки и раскрытие JSON на примере |
| STORY-0004/ac-submission | — | not_run | — |

## Выпуск и откат
Записи ENS — скриптом; API и `/verify` — деплоем сервиса в Vercel. Откат: убрать маршрут
и env; записи ENS можно перезаписать или очистить, имя остаётся за Licensr.

## Открытые вопросы
Блокирующие:

Нет.

Decided: [ens-name] Регистрацию подписал серверный кошелёк Licensr (`LICENSR_PRIVATE_KEY`), владелец пополнил его в Ethereum mainnet. Имя — `licensr.eth`, куплено 05.12.2026. Решение владельца (IrvinJang) в рабочей сессии 05.12.2026.

Decided: [agent-naming] Метка агента — `name` карточки ERC-8004, метка эмитента — `issuerName` из блока выпуска пайплайна. Имя в манифест не кладём. Решение владельца (IrvinJang) в рабочей сессии 05.12.2026.

Неблокирующие:

Администратор может передать опциональный endpoint при ручной выдаче имени через `POST /names`. Проверка сертификата не зависит от этой записи. [Контракт API](../architecture/contracts/certification-api.md#расширение-ens) · [FEAT-0005](../product/features/feat-0005-agent-discovery.md)

Not decided: [name-certificate-update] Как сохранять выданное имя при новом сертификате или новой версии агента? При первой выдаче занятая метка отклоняется. Сценарий обновления привязки требует отдельного правила.

Decided: [agent-rename-access] Метод замены имени доступен только админу (`ADMIN_TOKEN`). Решение пользователя в рабочей сессии 06.12.2026 (чат Claude Code).

Decided: [agent-rename-replace] Замена имени не сохраняет старое имя: оно отвязывается, истории нет. Сертификаты агента метод не читает и не меняет; имя принадлежит агенту (токену), а не одному сертификату. Решение пользователя в рабочей сессии 06.12.2026 (чат Claude Code).

Decided: [agent-rename-previous-name] Старое имя передаёт админ в поле `previousName`. Решение пользователя в рабочей сессии 06.12.2026 (чат Claude Code).

Not decided: [agent-rename-first-name] Требуется ли `previousName`? Черновик делает поле обязательным: первую выдачу имени выполняют выпуск и `POST /names`. Подтвердить или разрешить метод без `previousName` (тогда у нового имени нет записей `io.licensr.*`, кроме `addr`).

Not decided: [agent-rename-shape] Путь `PUT /agents/:tokenId/name` и поле `name` как полное имя в пространстве Licensr предложены черновиком, решения пользователя нет.

Not decided: [agent-rename-token-transfer] Что делать, если владелец токена сменился после выдачи имени и `addr` старого имени больше не равен `ownerOf(tokenId)`. Черновик отказывает с `422 previous_name_mismatch`.

Not decided: [agent-rename-atomic] Нужна ли одна транзакция для записи нового имени и отвязки старого. Проверено 06.12.2026 симуляцией `eth_call` на mainnet: `multicall` резолвера принимает `setText` для двух разных имён. Реализация использует две транзакции подряд по `agent-rename-order`, потому что `publish` сам проверяет свободу имени. Оставить так или объединить.

Not decided: [agent-rename-unlink-abi] Подтверждено симуляцией `eth_call` на mainnet 06.12.2026: `linkToRecord(bytes name, uint256 recordId)` на резолвере `licensr.eth` с адреса Licensr проходит, с постороннего адреса откатывается (роль `ROLE_LINK`). Не подтверждено боевой записью, что отвязанное имя получает `getRecordId` равный `0` и снова считается свободным для `publish`; это проверяется в сетевом сценарии.

## Definition of Done
- [ ] Критерии проверены, evidence (ссылки ENS App, хеши транзакций, вывод тестов) сохранено.
- [ ] Требуемая документация обновлена.
- [ ] Заявка на приз ENS: живая ссылка на `/verify`, видео, `FEEDBACK.md` до 06.12.2026 17:00 UTC.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Реализация — `services/certification/`; PR, видео и QA-прогоны добавляются ссылками.
