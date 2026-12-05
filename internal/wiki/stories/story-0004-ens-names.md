---
schema_version: 2
id: "STORY-0004"
project: "licensr"
kind: "story"
title: "ENS-имена эмитентов и агентов и проверка сертификата по имени"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/product/features/feat-0004-certificate-consumption.md", "internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/architecture/technical-context.md", "internal/wiki/architecture/contracts/certification-api.md", "internal/wiki/stories/story-0002-agent-binding.md", "internal/notes/research/agent-spending-assessment-research.md", "internal/notes/daily/2026-12-04/youtube-r5LvGGjNU3w.md", "internal/notes/ideas/paid-ens-name-on-issuance.md", "https://docs.ens.domains/ensv2/subnames/", "https://docs.ens.domains/ensv2/eth-registrar/"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0004", "FEAT-0003"]
primary_feature: "FEAT-0004"
feature_exemption: null
delivery_status: "in_progress"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0001", "STORY-0002", "STORY-0003", "FEAT-0005", "FEAT-0006", "DOC-0002", "DOC-0004", "DOC-0005", "DOC-0007", "DOC-0008", "NOTE-0018"]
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
- Опция «выдать имя агенту»: метод `POST /names` после выпуска сертификата.
- Имя эмитента — скриптом `scripts/ens-publish.ts`.
- Метод `GET /names/:name/verify` в `services/certification/`.
- Отдельная публичная страница `/verify`. Поиск по ENS использует новый метод проверки по имени. Поиск по адресу использует список UID по ключу предъявления и проверку выбранного UID.
- README, `FEEDBACK.md` для ENS, живая ссылка, кусок видео.

**Out:**
- Изменение схем EAS (имя в сертификат не пишется; связь только из ENS в EAS).
- ENSIP-25 (связь с ERC-8004), ENSIP-31 (предпочтения оплаты), Enhanced Access Control — возможные следующие шаги.
- Обязательное имя для каждого сертификата; поле имени внутри `POST /agent-certificates`; удаление имени при отзыве.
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
| Родительское имя | `licensr.eth`, владелец — кошелёк аккредитатора Licensr. Для приёмки предлагается явно записать Base-адрес аккредитатора на родительском имени |
| Эмитент | `<эмитент>.licensr.eth` |
| Агент | `<агент>.licensr.eth` — **опция**: имя выдаётся, только если его запросили после выпуска сертификата. Без имени сертификат проверяется по UID, как сейчас |
| Поддомены | Набор записей для каждого полного имени в резолвере `licensr.eth` (wildcard, без отдельного токена). Адрес родительского имени публикуется на самом имени, чтобы свободные подимена не наследовали его из набора по умолчанию. Оплачивается газ записей. [ENSv2](https://docs.ens.domains/ensv2/subnames/) |
| Записи эмитента | `addr` для Base (coinType 2147492101) = ключ эмитента; text `io.licensr.accreditation` = UID Issuer Accreditation |
| Записи агента | `addr` для Base = ключ предъявления (`recipient` Agent Certificate); text `io.licensr.certificate` = UID Agent Certificate; text `io.licensr.issuer` = имя эмитента; ENSIP-26 `agent-endpoint[mcp]` или `[web]`, если у агента есть адрес |
| Кто пишет | Имя агента публикует Licensr через admin-метод `POST /names`. Для имени эмитента используется `scripts/ens-publish.ts`. Параметры и отказы описаны в [контракте API](../architecture/contracts/certification-api.md#расширение-ens) |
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

## Сценарии
1. Licensr регистрирует `licensr.eth` и публикует имя эмитента. Эмитент выпускает сертификат и по желанию запрашивает имя агенту у Licensr, который публикует имя через `POST /names`.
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
- [ ] **[ac-name-option]** Дано: действительный сертификат без имени. Когда вызывают `POST /names` с его UID, свободной меткой и опубликованным именем эмитента, подимя агента резолвится с записями из таблицы решений. Для отозванного сертификата или занятой метки запрос отклоняется до записи в ENS. Без имени сертификат проверяется по UID.
- [ ] **[ac-name-concurrent-issue]** Дано: два действительных сертификата. Когда два запроса пытаются занять одну метку, только один получает имя. ENS возвращает полный набор записей выданного имени, а второй запрос не перезаписывает эти записи.
- [ ] **[ac-verify-by-name-valid]** Дано: у агента действительный сертификат. Когда вызывают `GET /names/<агент>.licensr.eth/verify`, ответ — `valid`, с `name`, `issuerName` и той же цепочкой, что проверка по UID. Проверяет `FEAT-0004/check-applicability`.
- [ ] **[ac-verify-by-name-revoked]** Дано: сертификат отозван в EAS, записи ENS не менялись. Когда вызывают проверку по имени, ответ — `revoked`.
- [ ] **[ac-agent-mismatch]** Дано: `addr` имени агента не равен `recipient` сертификата. Когда вызывают проверку по имени, ответ — `name_mismatch`. Проверяет `STORY-0004/name-binds-agent`.
- [ ] **[ac-issuer-mismatch]** Дано: `addr` имени эмитента не равен `attester` сертификата. Когда вызывают проверку по имени, ответ — `name_mismatch`. Проверяет `STORY-0004/name-binds-issuer`.
- [ ] **[ac-accreditation-mismatch]** Дано: имя эмитента правильно указывает на ключ, но содержит другой UID аккредитации. Когда проверяют имя агента, результат — `name_mismatch`. Когда запрашивают публикацию имени с тем же эмитентом, сервис отклоняет запрос до записи в ENS. Проверяет `STORY-0004/name-binds-issuer`.
- [ ] **[ac-outside-namespace]** Дано: ENS-имя вне пространства Licensr. Когда проверяют это имя через публичный метод Licensr, сервис возвращает `400 invalid_request`.
- [ ] **[ac-ens-unavailable]** Дано: RPC ENS недоступен. Когда проверяют имя агента, API возвращает `502 chain_unavailable`, а `/verify` сообщает, что проверка временно недоступна. Когда запрашивают выдачу имени при недоступном чтении ENS, сервис не отправляет транзакцию.
- [ ] **[ac-name-not-found]** Дано: у имени нет записи `io.licensr.certificate`. Когда вызывают проверку, ответ — `404 name_not_found`.
- [ ] **[ac-public-verify]** Дано: сертификат с ENS-именем. Когда акцептор открывает `/verify` без токена и находит сертификат по имени или по адресу, карточка показывает актуальный статус и критерии, а ссылки открывают запись и транзакцию выдачи этого сертификата. Если у кошелька несколько сертификатов, выбор другого сертификата меняет данные и ссылки.
- [ ] **[ac-eas-assessment]** Дано: у Master Certificate произвольный набор критериев в рамках схемы, а ключи `results` записаны в другом порядке. Когда открывают карточку, оценки привязаны к критериям по ключу. Можно раскрыть оба JSON и открыть исходные записи EAS. Проверяет `STORY-0004/assessment-from-eas`.
- [ ] **[ac-submission]** README описывает имена, записи и проверку по имени со ссылками на ENS App и транзакции. В репо есть `FEEDBACK.md`. В заявку входят живая ссылка на `/verify` и [общее видео проекта на 2–4 минуты](https://ethglobal.com/events/agenticmarkets/info/details) с проверкой по имени.

`ac-public-verify` заменяет `ac-stand` по запросу перенести проверку на отдельную публичную страницу.

## Техническое влияние
- `services/certification/src/names.ts` — выдача имени, резолв и сверка. `api.ts` — методы выдачи и проверки имени. `/verify` — отдельный публичный маршрут сертификата.
- `scripts/ens-publish.ts` — регистрация `licensr.eth` и имени эмитента ключом Licensr в mainnet.
- Новая переменная `ETH_RPC_URL`; газ записей в Ethereum mainnet платит кошелёк Licensr.
- Адреса контрактов ENSv2 берутся из официальной документации; ENSv2 в mainnet с 27.10.2026.

## Влияние на документацию
- [Контракт API](../architecture/contracts/certification-api.md): методы `POST /names` и `GET /names/:name/verify`, статус `name_mismatch`, `404 name_not_found`.
- [deployment](../architecture/deployment.md): `ETH_RPC_URL`, владелец `licensr.eth`.
- [Технический контекст](../architecture/technical-context.md): ENS — точка входа проверки, ключи записей.
- [Глоссарий](../product/glossary.md): заменить заглушку `io.evallens.certificate.*` ключами `io.licensr.*`.
- [FEAT-0004](../product/features/feat-0004-certificate-consumption.md): ссылка на Story в «Реализации».

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
Реализация проверена локально на тестовых адаптерах EAS и ENS. Успешная выдача по API, отзыв, сверка адресов и аккредитации, занятая метка и ошибки проверяются в [names.test.ts](../../../services/certification/test/names.test.ts). Сетевой сценарий с настоящей записью ENS ещё не пройден.

Unit-тесты сверки — `vitest` с фейковым резолвером и фейковым EAS.
Сквозной сценарий — реальные имена в ENS mainnet и сертификаты в Base mainnet.

| AC | Локально | Mainnet | Evidence |
|---|---|---|---|
| STORY-0004/ac-names-resolve | — | not_run | — |
| STORY-0004/ac-name-option | not_run | not_run | — |
| STORY-0004/ac-name-concurrent-issue | not_run | — | — |
| STORY-0004/ac-verify-by-name-valid | not_run | not_run | — |
| STORY-0004/ac-verify-by-name-revoked | not_run | not_run | — |
| STORY-0004/ac-agent-mismatch | not_run | — | — |
| STORY-0004/ac-issuer-mismatch | not_run | — | — |
| STORY-0004/ac-accreditation-mismatch | not_run | — | — |
| STORY-0004/ac-outside-namespace | not_run | — | — |
| STORY-0004/ac-ens-unavailable | not_run | — | — |
| STORY-0004/ac-name-not-found | not_run | not_run | — |
| STORY-0004/ac-public-verify | — | not_run | Есть дизайн-прототип |
| STORY-0004/ac-eas-assessment | — | not_run | В Chrome проверены строки и раскрытие JSON на примере |
| STORY-0004/ac-submission | — | not_run | — |

## Выпуск и откат
Записи ENS — скриптом; API и `/verify` — деплоем сервиса в Vercel. Откат: убрать маршрут
и env; записи ENS можно перезаписать или очистить, имя остаётся за Licensr.

## Открытые вопросы
Блокирующие:

`isAvailable("licensr")` вернул `true` на [блоке Ethereum mainnet 26560202](https://etherscan.io/block/26560202) через PublicNode и dRPC. Перед регистрацией повторить чтение и получить актуальную цену. Предыдущее наблюдение и оценка стоимости находятся в [NOTE-0018](../../notes/ideas/paid-ens-name-on-issuance.md). Регистрация требует [commit и register](https://docs.ens.domains/ensv2/eth-registrar/#registering-a-name) с паузой между транзакциями.

Not decided: [ens-name] Какой кошелёк Licensr подпишет регистрацию, кто пополнит его на регистрацию и газ и какое родительское имя используем, если `licensr.eth` станет недоступно?

Неблокирующие:

Not decided: [agent-naming] Как предлагать метку агенту: из `agentId` или из имени в карточке агента, когда появится каталог? Для MVP администратор передаёт `label` явно. В манифесте v0 отдельного имени агента нет. [STORY-0002](story-0002-agent-binding.md)

До подключения каталога администратор может передать опциональный endpoint при выдаче имени. Проверка сертификата не зависит от этой записи. [Контракт API](../architecture/contracts/certification-api.md#расширение-ens) · [FEAT-0005](../product/features/feat-0005-agent-discovery.md)

Not decided: [name-certificate-update] Как сохранять выданное имя при новом сертификате или новой версии агента? При первой выдаче занятая метка отклоняется. Сценарий обновления привязки требует отдельного правила.

## Definition of Done
- [ ] Критерии проверены, evidence (ссылки ENS App, хеши транзакций, вывод тестов) сохранено.
- [ ] Требуемая документация обновлена.
- [ ] Заявка на приз ENS: живая ссылка на `/verify`, видео, `FEEDBACK.md` до 06.12.2026 17:00 UTC.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Реализация — `services/certification/`; PR, видео и QA-прогоны добавляются ссылками.
