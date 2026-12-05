---
schema_version: 2
id: "STORY-0006"
project: "licensr"
kind: "story"
title: "Карточка агента в ERC-8004 и сертификат на неё"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/product/features/feat-0005-agent-discovery.md", "internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/architecture/contracts/certification-api.md", "https://eips.ethereum.org/EIPS/eip-8004", "https://github.com/erc-8004/erc-8004-contracts", "https://8004scan.io/agents/base/1150058"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0005", "FEAT-0003"]
primary_feature: "FEAT-0005"
feature_exemption: null
delivery_status: "in_review"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0002", "STORY-0004", "DEC-0001", "DOC-0005", "DOC-0006", "DOC-0007"]
---

# Карточка агента в ERC-8004 и сертификат на неё

## Цель и основание
Агентов ищут в публичном реестре ERC-8004 и его обозревателях (8004scan): там
больше 2,5 млн записей, но проверенных почти нет. Наш сертификат там не виден,
а агенту без эмитента нечего показать о себе.

Нужно, чтобы агент бесплатно получал через Licensr стандартную карточку ERC-8004,
сертификат выпускался на его ID в этом реестре, а результат сертификации был
виден в реестре рядом с агентом.

Решения IrvinJang в сессии Claude Code 05.12.2026:
- карточка — стандарт ERC-8004 вместо собственной схемы Agent Profile ([FEAT-0005](../product/features/feat-0005-agent-discovery.md#замены-требований));
- карточку выпускает Licensr и передаёт запись агенту, газ платит Licensr.

## Изменение
- **Карточка.** `POST /agent-cards` регистрирует агента в ERC-8004 и передаёт запись ему.
- **ID агента в сертификате.** Вместо произвольной строки из [STORY-0002](story-0002-agent-binding.md) выпуск требует ID в ERC-8004. Владельцем записи должен быть ключ предъявления.
- **Страница агента.** `GET /agents/:chainId/:tokenId` возвращает карточку, сертификаты и уровень доверия.
- **Репутация.** Licensr публикует запись в Reputation Registry при выпуске и отзывает её при отзыве сертификата.

## Scope

**In:**
- `POST /agent-cards` — выпуск карточки и передача записи.
- `GET /agents/:chainId/:tokenId` — страница агента (JSON).
- `POST /agent-certificates`: формат `agentId` и проверка владельца записи; запись в Reputation Registry.
- `POST /revocations`: отзыв записи репутации при отзыве Agent Certificate.
- Демо-стенд и `npm run e2e` — шаг выпуска карточки перед сертификатом.
- Документация по списку ниже.

**Out:**
- Индексатор, каталог и MCP-сервер ([FEAT-0005](../product/features/feat-0005-agent-discovery.md)) — отдельная Story.
- Изменение схем EAS.
- Validation Registry ERC-8004: не развёрнут.
- Отзыв записи репутации при отзыве Master Certificate или аккредитации и по истечении срока: актуальный статус всегда по ссылке на `/verify` в записи.
- Обновление карточки после передачи — делает владелец записи сам.
- Защита от массового выпуска карточек на новые ключи.
- Сертификаты, выпущенные до этой Story: остаются действительными, на страницу агента не попадают.

## Решения для MVP
Самый простой вариант; пересматривается после MVP.

| Тема | Решение |
|---|---|
| Реестры | Base mainnet: Identity `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`, Reputation `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` |
| ID агента | `eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432:<tokenId>` — строка в поле `agentId` сертификата |
| Запрос карточки | `{ agent, card: { name, description, image?, services[], x402Support?, tags? }, signature, deadline }`. Публичный метод |
| Подпись агента | EIP-712, домен `{ name: "Licensr", version: "0", chainId: 8453 }`, тип `AgentCardRequest { address agent, bytes32 cardHash, uint64 deadline }`, `cardHash = keccak256(canonicalJson(card))`. Подписал не `agent` или срок прошёл — `403 invalid_signature` |
| Проверка карточки | Непустые `name` и `description`; от 1 до 20 сервисов с непустыми `name` и `endpoint`; хотя бы один `MCP`, `A2A` или `web`. Иначе `400 card_invalid` |
| Одна бесплатная | У `agent` уже есть запись в Identity Registry (`balanceOf > 0`) — `409 card_exists`. Своей базы нет |
| Выпуск | Ключ Licensr: `register()` → `setAgentURI(tokenId, data:…)` → `transferFrom(licensr, agent, tokenId)`. Ответ `201 { agentId, tokenId, txHashes }`, где `tokenId` — десятичная строка, `txHashes` — хеши по порядку |
| Файл карточки | Поля запроса плюс `type: registration-v1`, `active: true`, `x402Support` (по умолчанию `false`), `registrations: [{ agentId: tokenId, agentRegistry: "eip155:8453:0x8004A169…" }]`, `supportedTrust: ["reputation"]` и сервис `{ name: "Licensr", endpoint: "<PUBLIC_URL>/agents/8453/<tokenId>", version: "v0" }`. Хранится как `data:application/json;base64,…` |
| Сбой посреди выпуска | `502 chain_unavailable`. Если запись уже зарегистрирована, она остаётся у Licensr; повтор запроса создаёт новую |
| Сертификат | `agentId` не в формате ID агента — `400 invalid_request`. `ownerOf(tokenId) ≠ presentationKey` или записи нет — `403 agent_owner_mismatch`. Обе проверки — до транзакции |
| Запись репутации | После выпуска: `giveFeedback(tokenId, 100, 0, "certification", <UID сертификата>, "", "<PUBLIC_URL>/certificates/<UID>/verify", 0x0)` ключом Licensr. Ответ выпуска дополняется `reputationTxHash` |
| Отзыв записи | После отзыва Agent Certificate: найти запись через `readAllFeedback(tokenId, [licensr], "certification", <UID>, false)` и вызвать `revokeFeedback`. Ответ дополняется `reputationTxHash` |
| Сбой записи репутации | Выпуск и отзыв сертификата не откатываются: `reputationTxHash: null` |
| Страница агента | `GET /agents/:chainId/:tokenId`: владелец (`ownerOf`), карточка из `tokenURI`, сертификаты владельца из индексатора с этим `agentId`, статус каждого через проверку цепочки. Правила чтения карточки и статусы ответа описаны в [контракте API](../architecture/contracts/certification-api.md#get-agentschainidtokenid--публичный-профиль-erc-8004) |
| Новая переменная | `PUBLIC_URL` — внешний адрес сервиса для ссылок в карточке и записи репутации; по умолчанию `https://licensr-certification.vercel.app` |

Ответ страницы агента:
```json
{
  "agentId": "eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432:123",
  "owner": "0x…",
  "card": { "type": "https://eips.ethereum.org/EIPS/eip-8004#registration-v1", "name": "…", "services": [] },
  "level": "self_declared | certified",
  "certificates": [ { "uid": "0x…", "status": "valid", "issuer": "0x…", "scope": "…", "results": { "security": 8 } } ]
}
```

## Сценарии
1. Агент подписывает описание своим ключом и вызывает `POST /agent-cards`.
2. Licensr регистрирует запись, пишет карточку и передаёт запись агенту. Агент виден в 8004scan с сервисом `Licensr`.
3. Агент проходит аттестацию. Эмитент выпускает сертификат с `agentId` = ID агента; сервис проверяет, что владелец записи — ключ предъявления.
4. Licensr публикует запись о сертификации в Reputation Registry.
5. Любой открывает ссылку `Licensr` из карточки и видит `certified` и оценки.
6. Эмитент отзывает сертификат: запись репутации отзывается, страница показывает `self_declared` и сертификат со статусом `revoked`.

Агент, зарегистрированный самостоятельно, начинает с шага 3; страница агента для него работает так же.

Новые коды ошибок: `400 card_invalid`, `409 card_exists`, `403 agent_owner_mismatch`, `404 agent_not_found`.

## Критерии приёмки
- [ ] **[ac-card-issued]** Дано, что у ключа K нет записи в Identity Registry. Когда вызывают `POST /agent-cards` с подписью K, ответ `201`; `ownerOf(tokenId)` = K; `tokenURI` — файл `registration-v1` с этим ID в `registrations` и сервисом `Licensr`. Проверяет `FEAT-0005/card-standard`, `FEAT-0005/licensr-link`, `FEAT-0005/profile-key`.
- [ ] **[ac-card-in-scanner]** Дано, что карточка выпущена в Base mainnet. Когда её открывают в 8004scan, агент виден с именем, описанием и сервисами, а в разборе карточки нет ошибок. Проверяет `FEAT-0005/card-standard`.
- [ ] **[ac-card-invalid]** Дано, что в карточке нет имени, описания или сервиса MCP, A2A или web. Когда её отправляют, ответ `400 card_invalid`, транзакций нет. Проверяет `FEAT-0005/self-declared-profile`.
- [ ] **[ac-card-foreign-signature]** Дано, что запрос подписан не ключом `agent` или его срок прошёл. Когда его отправляют, ответ `403 invalid_signature`, транзакций нет. Проверяет `FEAT-0005/profile-key`.
- [ ] **[ac-card-exists]** Дано, что у ключа K уже есть запись в реестре. Когда для K запрашивают карточку, ответ `409 card_exists`, транзакций нет. Проверяет `FEAT-0005/sponsored-issue`.
- [ ] **[ac-cert-agent-format]** Дано, что `agentId` в запросе выпуска не в формате ID агента ERC-8004. Когда эмитент запрашивает выпуск, ответ `400 invalid_request`, транзакций нет. Проверяет `FEAT-0003/subject-binding`.
- [ ] **[ac-cert-agent-owner]** Дано, что владелец записи `agentId` не равен `presentationKey` или записи нет. Когда эмитент запрашивает выпуск, ответ `403 agent_owner_mismatch`, транзакций нет. Проверяет `FEAT-0003/subject-binding`.
- [ ] **[ac-reputation-on-issue]** Дано, что сертификат выпущен на ID агента. Когда читают Reputation Registry по этому ID, есть запись от адреса Licensr: значение `100`, `tag1 = certification`, `tag2` = UID сертификата; ответ выпуска содержит `reputationTxHash`. Проверяет `FEAT-0005/reputation-signal`.
- [ ] **[ac-reputation-on-revoke]** Дано, что сертификат с записью репутации отозван через `POST /revocations`. Когда читают эту запись, она отмечена отозванной. Проверяет `FEAT-0005/reputation-signal`.
- [ ] **[ac-reputation-failure]** Дано, что запись в Reputation Registry не прошла. Когда эмитент выпускает сертификат, сертификат выпущен, ответ `201` с `reputationTxHash: null`.
- [ ] **[ac-agent-page-levels]** Дано, что у агента сначала нет сертификата, потом действующий, потом отозванный. Когда вызывают `GET /agents/8453/<tokenId>`, `level` последовательно `self_declared`, `certified` с оценками, `self_declared` с сертификатом в статусе `revoked`. Проверяет `FEAT-0005/trust-from-chain`, `FEAT-0005/status-from-eas`.
- [ ] **[ac-self-registered]** Дано, что агент зарегистрировался в реестре сам, а сертификат выпущен на его ID. Когда вызывают страницу агента, она показывает его карточку и `certified`. Проверяет `FEAT-0005/self-declared-profile`.
- [ ] **[ac-agent-not-found]** Дано, что записи с таким номером нет или сеть не Base. Когда вызывают страницу агента, ответ `404 agent_not_found`.

## Техническое влияние
- `services/certification/src/erc8004.ts` — новый: адреса и ABI реестров (`register`, `setAgentURI`, `transferFrom`, `ownerOf`, `balanceOf`, `tokenURI`, `giveFeedback`, `readAllFeedback`, `revokeFeedback`), сборка файла карточки, разбор `tokenURI`. В тестах — фейк в памяти, как `holderIndexer`.
- `src/api.ts`: маршруты `POST /agent-cards`, `GET /agents/:chainId/:tokenId`; в выпуске — проверка формата `agentId` и владельца до транзакции, запись репутации после; в отзыве — отзыв записи репутации.
- `src/consent.ts` или новый модуль: EIP-712 `AgentCardRequest` и помощник подписи.
- `src/config.ts`, `.env.example`: `PUBLIC_URL`.
- `src/stand.ts`, `src/stand-page.ts`: колонка сертификанта выпускает карточку демо-ключом сертификанта и показывает ID; поле Agent принимает ID агента.
- `scripts/e2e.ts`: выпуск карточки перед сертификатом; проверки `ac-card-issued`, `ac-reputation-on-issue`, `ac-reputation-on-revoke`.
- Сигнатуры функций реестров сверить с ABI контрактов перед реализацией; по спецификации — как в таблице решений.
- Газ: на одну карточку три транзакции, на сертификат и отзыв — по одной дополнительной. Платит ключ Licensr на Base.
- Схемы EAS не меняются. Контракт API `v0` — черновик; новое правило для `agentId` ломает запросы с произвольной строкой без периода совместимости.

## Влияние на документацию
Сделано вместе с этой Story (черновики):
- [FEAT-0005](../product/features/feat-0005-agent-discovery.md): карточка ERC-8004 вместо Agent Profile, правила `card-standard`, `licensr-link`, `reputation-signal`, замена требований.
- [FEAT-0003](../product/features/feat-0003-certificate-lifecycle.md): `subject-binding` — ID агента в ERC-8004 и проверка владельца записи.
- [FEAT-0004](../product/features/feat-0004-certificate-consumption.md): где агент показывает сертификат — карточка ERC-8004 со ссылкой на Licensr.
- [Глоссарий](../product/glossary.md): «ID агента», «Карточка агента», ERC-8004.
- [DEC-0001](../decisions/dec-0001-agent-manifest-and-black-box-assessment.md): идентичность агента — ID в ERC-8004.
- [Технический контекст](../architecture/technical-context.md): ID агента в Agent Certificate.
- [Контракт API](../architecture/contracts/certification-api.md) и [схемы EAS](../architecture/contracts/eas-schemas.md): пометка о планируемом формате `agentId`.

Обновлено в локальной реализации:
- [Контракт API](../architecture/contracts/certification-api.md): методы `POST /agent-cards`, `GET /agents/:chainId/:tokenId`, правило `agentId`, коды ошибок, `reputationTxHash`.
- [Схемы EAS](../architecture/contracts/eas-schemas.md): смысл `agentId`; адреса реестров ERC-8004 в таблице сетей.
- [Развёртывание](../architecture/deployment.md): `PUBLIC_URL`, газ на карточки и записи репутации, шаг стенда.
- [development](../architecture/development.md): пример запроса выпуска с ID агента.
- [README сервиса](../../../services/certification/README.md).

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
Локальный прогон `npm test` от базового коммита `2c68724` с изменениями STORY-0006
прошёл 62 теста в 4 файлах. EAS, индексатор и реестры ERC-8004 заменены фейками в памяти.
`npm run typecheck` прошёл. Сквозной `npm run e2e` и просмотр выпущенной карточки в 8004scan
ожидают приёмки на Base mainnet. Деплой не выполнялся.

Локальный `GET /stand` вернул форму выпуска и JavaScript, который успешно разобрал Node.js.
Интерактивная проверка в Safari прервалась при смене активной вкладки.

После интеграции со [STORY-0005](story-0005-manifest-publication.md) запись репутации
создаётся после подтверждения EAS, в том числе при возобновлении отложенного выпуска.
Закрытое хранилище резервирует одну попытку для UID и сохраняет полученный хеш.
Если процесс оборвался после резервирования, повтор запроса не отправляет вторую
транзакцию, а `reputationTxHash` может остаться `null`. Выпуски, подготовленные до STORY-0006,
могут завершиться по прежним подписанным запросам.

Интеграционный прогон поверх `c65ba58` прошёл 72 теста в 4 файлах и `npm run typecheck`.
Проверены возобновление выпуска после `202`, повтор того же запроса с сохранённым UID
и единственная попытка записи репутации при обработке двумя экземплярами сервиса.
После включения STORY-0003 (`107ae3b`) прошли 80 тестов в 5 файлах и `npm run typecheck`.
Один сценарий SpendGuard для локального форка Base пропущен без `SPEND_FORK_ENV`.

Evidence локального прогона — тесты с метками `[spec:STORY-0006/…]` в
[api.test.ts](../../../services/certification/test/api.test.ts) и цикл подписи демо-держателем
в [stand.test.ts](../../../services/certification/test/stand.test.ts).

| AC | Локально | Base mainnet | Evidence |
|---|---|---|---|
| STORY-0006/ac-card-issued | pass | not_run | `201`, владелец, метаданные и три хеша |
| STORY-0006/ac-card-in-scanner | — | not_run | Требуется карточка в Base mainnet и просмотр в 8004scan |
| STORY-0006/ac-card-invalid | pass | — | `400` без записи |
| STORY-0006/ac-card-foreign-signature | pass | — | `403` для чужой подписи, изменения карточки и истёкшего запроса |
| STORY-0006/ac-card-exists | pass | — | `409` при наличии записи и при повторном запросе в одном процессе |
| STORY-0006/ac-cert-agent-format | pass | — | `400` для неверных форматов, сетей и реестров |
| STORY-0006/ac-cert-agent-owner | pass | — | `403` для отсутствующей и принадлежащей другому ключу записи |
| STORY-0006/ac-reputation-on-issue | pass | not_run | API записывает feedback и возвращает его хеш |
| STORY-0006/ac-reputation-on-revoke | pass | not_run | API отзывает соответствующий feedback |
| STORY-0006/ac-reputation-failure | pass | — | При сбое feedback сохраняется выпуск или отзыв в EAS |
| STORY-0006/ac-agent-page-levels | pass | not_run | `self_declared → certified → self_declared` |
| STORY-0006/ac-self-registered | pass | — | Выпуск на существующую карточку и профиль с сертификатом |
| STORY-0006/ac-agent-not-found | pass | — | `404` для отсутствующей записи или другой сети |

## Выпуск и откат
Деплой сервиса в Vercel по [deployment](../architecture/deployment.md), перед ним — `PUBLIC_URL`
в Production и Preview и ETH на ключе Licensr. Миграций нет.
Откат — предыдущий деплой Vercel. Записи в реестрах ERC-8004 при откате остаются: карточки
принадлежат агентам, записи репутации можно отозвать ключом Licensr.

## Открытые вопросы
Блокирующие для прогона в сети (не для реализации):

Not decided: [licensr-gas] Кто и когда пополняет ключ Licensr на Base? На 05.12.2026 на нём около 0,0002 ETH; этого не хватило для прогона STORY-0002.

Непроверенные факты:

Not decided: [scanner-display] Покажет ли 8004scan сервис `Licensr` в карточке и как учтёт запись репутации с тегом `certification`? Проверяется по `ac-card-in-scanner` и `ac-reputation-on-issue`.

## Definition of Done
- [ ] Критерии проверены, evidence сохранено.
- [x] Требуемая документация обновлена.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Реализация — `services/certification/`; PR и QA-прогоны добавляются ссылками.
