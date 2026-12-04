---
schema_version: 2
id: "STORY-0004"
project: "licensr"
kind: "story"
title: "ENS-имена эмитентов и агентов и проверка сертификата по имени"
status: "approved"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/product/features/feat-0004-certificate-consumption.md", "internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/architecture/technical-context.md", "internal/wiki/architecture/contracts/certification-api.md", "internal/notes/research/agent-spending-assessment-research.md", "internal/notes/daily/2026-12-04/youtube-r5LvGGjNU3w.md", "https://docs.ens.domains/ensv2/overview"]
approved_by: "IrvinJang"
approval_ref: "https://github.com/irvinGoVibe/LICENSR/pull/19"
feature_ids: ["FEAT-0004", "FEAT-0003"]
primary_feature: "FEAT-0004"
feature_exemption: null
delivery_status: "backlog"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["STORY-0001", "STORY-0003", "DOC-0002", "DOC-0004", "DOC-0005", "DOC-0007"]
---

# ENS-имена эмитентов и агентов и проверка сертификата по имени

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
  по ENS-имени, которая сверяет имя с сертификатом в обе стороны.
- **Стенд.** Сейчас: на `/stand` проверки по имени нет. Требуется: поле «проверить по имени»
  с живым результатом.

## Scope

**In:**
- Имя `licensr.eth` в ENS mainnet; поддомены эмитента и агентов.
- Опция «выдать имя агенту»: метод `POST /names` после выпуска сертификата.
- Имя эмитента — скриптом `scripts/ens-publish.ts`.
- Метод `GET /names/:name/verify` в `services/certification/`.
- Проверка по имени на `/stand`.
- README, `FEEDBACK.md` для ENS, живая ссылка, кусок видео.

**Out:**
- Изменение схем EAS (имя в сертификат не пишется; связь только из ENS в EAS).
- ENSIP-25 (связь с ERC-8004), ENSIP-31 (предпочтения оплаты), Enhanced Access Control — возможные следующие шаги.
- Обязательное имя для каждого сертификата; поле имени внутри `POST /agent-certificates`; удаление имени при отзыве.
- Регистрация имён эмитентов на их собственных доменах.

## Решения для MVP
Приняты в этой Story как самый простой вариант; пересматриваются после MVP.

| Тема | Решение |
|---|---|
| Сеть ENS | Ethereum mainnet (бонус приза). Сертификаты остаются в EAS на Base mainnet |
| Родительское имя | `licensr.eth`, владелец — кошелёк аккредитатора Licensr |
| Эмитент | `<эмитент>.licensr.eth` |
| Агент | `<агент>.licensr.eth` — **опция**: имя выдаётся, только если его запросили после выпуска сертификата. Без имени сертификат проверяется по UID, как сейчас |
| Поддомены | Записи в резолвере `licensr.eth` (wildcard, без отдельного токена): ENS за поддомены не берёт, платим только газ записей |
| Записи эмитента | `addr` для Base (coinType 2147492101) = ключ эмитента; text `io.licensr.accreditation` = UID Issuer Accreditation |
| Записи агента | `addr` для Base = ключ предъявления (`recipient` Agent Certificate); text `io.licensr.certificate` = UID Agent Certificate; text `io.licensr.issuer` = имя эмитента; ENSIP-26 `agent-endpoint[mcp]` или `[web]`, если у агента есть адрес |
| Кто пишет | Агент: `POST /names` (`certificateUid`, `label`, по `ADMIN_TOKEN`, как аккредитация). Сервис проверяет, что сертификат `valid` и имя свободно, и пишет записи ключом Licensr в mainnet. Эмитент: скрипт `scripts/ens-publish.ts` |
| Чтение | `viem` (`getEnsText`, `getEnsAddress`) через RPC Ethereum mainnet; новая переменная `ETH_RPC_URL` |
| Статус | Только из EAS через существующую проверку цепочки; ENS статус не хранит |

## Проверка по имени
`GET /names/:name/verify` (публичный):

1. Резолвит `io.licensr.certificate` и `addr` (Base) имени агента. Нет записи — `404 name_not_found`.
2. Проверяет цепочку сертификата существующей проверкой (`verify.ts`).
3. **[name-binds-agent]** `addr` имени агента равен `recipient` Agent Certificate, иначе `name_mismatch`.
4. **[name-binds-issuer]** Имя из `io.licensr.issuer` резолвится, его `addr` равен `attester` Agent Certificate, а `io.licensr.accreditation` — UID аккредитации из цепочки, иначе `name_mismatch`.
5. Ответ — ответ проверки по UID плюс `name`, `issuerName`, статус `name_mismatch` при несовпадении.

Никаких зашитых имён и адресов: всё берётся резолвом.

## Сценарии
1. Licensr регистрирует `licensr.eth` и имя эмитента. Эмитент выпускает сертификат и по желанию запрашивает имя агенту: `POST /names`.
2. Акцептор (или агент-клиент) вводит имя агента на стенде или вызывает `GET /names/:name/verify`.
3. Видит: эмитент `<эмитент>.licensr.eth`, аккредитован, сертификат действителен, оценки.
4. Эмитент отзывает сертификат в EAS; та же проверка по имени показывает `revoked` без изменений в ENS.

## Критерии приёмки
- [ ] **[ac-names-resolve]** Дано: имена зарегистрированы в ENS mainnet. Когда любой клиент резолвит `licensr.eth`, имя эмитента и имя агента, они возвращают `addr` и text-записи из таблицы решений.
- [ ] **[ac-name-option]** Дано: действительный сертификат без имени. Когда вызывают `POST /names` с его UID и свободной меткой, имя `<метка>.licensr.eth` резолвится с записями из таблицы решений; для отозванного сертификата или занятой метки — отказ без записи в ENS. Без вызова сертификат работает только по UID.
- [ ] **[ac-verify-by-name-valid]** Дано: у агента действительный сертификат. Когда вызывают `GET /names/<агент>.licensr.eth/verify`, ответ — `valid`, с `name`, `issuerName` и той же цепочкой, что проверка по UID. Проверяет `FEAT-0004/check-applicability`.
- [ ] **[ac-verify-by-name-revoked]** Дано: сертификат отозван в EAS, записи ENS не менялись. Когда вызывают проверку по имени, ответ — `revoked`.
- [ ] **[ac-agent-mismatch]** Дано: `addr` имени агента не равен `recipient` сертификата. Когда вызывают проверку по имени, ответ — `name_mismatch`. Проверяет `STORY-0004/name-binds-agent`.
- [ ] **[ac-issuer-mismatch]** Дано: `addr` имени эмитента не равен `attester` сертификата. Когда вызывают проверку по имени, ответ — `name_mismatch`. Проверяет `STORY-0004/name-binds-issuer`.
- [ ] **[ac-name-not-found]** Дано: у имени нет записи `io.licensr.certificate`. Когда вызывают проверку, ответ — `404 name_not_found`.
- [ ] **[ac-stand]** Когда на `/stand` вводят имя агента, страница показывает эмитента, статус и цепочку из живого резолва; ссылка открывается без токена.
- [ ] **[ac-submission]** README описывает имена, записи и проверку по имени со ссылками на ENS App и транзакции; в репо есть `FEEDBACK.md`; в заявке живая ссылка на стенд.

## Техническое влияние
- `services/certification/src/names.ts` — выдача имени, резолв и сверка; маршруты `POST /names` и `GET /names/:name/verify` в `api.ts`; секция на странице стенда.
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
Unit-тесты сверки — `vitest` с фейковым резолвером и фейковым EAS.
Сквозной сценарий — реальные имена в ENS mainnet и сертификаты в Base mainnet.

| AC | Локально | Mainnet | Evidence |
|---|---|---|---|
| STORY-0004/ac-names-resolve | — | not_run | — |
| STORY-0004/ac-name-option | not_run | not_run | — |
| STORY-0004/ac-verify-by-name-valid | not_run | not_run | — |
| STORY-0004/ac-verify-by-name-revoked | not_run | not_run | — |
| STORY-0004/ac-agent-mismatch | not_run | — | — |
| STORY-0004/ac-issuer-mismatch | not_run | — | — |
| STORY-0004/ac-name-not-found | not_run | not_run | — |
| STORY-0004/ac-stand | — | not_run | — |
| STORY-0004/ac-submission | — | not_run | — |

## Выпуск и откат
Записи ENS — скриптом; метод и секция стенда — деплоем сервиса в Vercel. Откат: убрать маршрут
и env; записи ENS можно перезаписать или очистить, имя остаётся за Licensr.

## Открытые вопросы
Блокирующие:

Not decided: [ens-name] Свободно ли `licensr.eth` в mainnet и кто платит регистрацию и газ (по исследованию 03.12: ENSv2 берёт $8 в год в USDC за имя от 5 символов плюс газ mainnet; поддомены бесплатны, только газ)? Если занято — какое имя берём?

Неблокирующие:

Not decided: [agent-naming] Как называть агентов: по `agentId` из сертификата или по имени из манифеста?

## Definition of Done
- [ ] Критерии проверены, evidence (ссылки ENS App, хеши транзакций, вывод тестов) сохранено.
- [ ] Требуемая документация обновлена.
- [ ] Заявка на приз ENS: живая ссылка, видео, `FEEDBACK.md` до 06.12.2026 17:00 UTC.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Реализация — `services/certification/`; PR, видео и QA-прогоны добавляются ссылками.
