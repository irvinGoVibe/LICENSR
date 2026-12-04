---
schema_version: 2
id: "STORY-0001"
project: "licensr"
kind: "story"
title: "MVP модуля сертификации: аккредитация, выпуск, отзыв и проверка в EAS"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-04"
verified_at: null
sources: ["internal/wiki/product/features/feat-0003-certificate-lifecycle.md", "internal/wiki/architecture/technical-context.md", "internal/wiki/product/first-release-modules.md", "internal/wiki/product/glossary.md"]
approved_by: null
approval_ref: null
feature_ids: ["FEAT-0003"]
primary_feature: "FEAT-0003"
feature_exemption: null
delivery_status: "backlog"
linear_issues: []
execution_synced_at: null
release_ids: []
related_ids: ["DOC-0002", "DOC-0003", "DOC-0004"]
---

# MVP модуля сертификации: аккредитация, выпуск, отзыв и проверка в EAS

## Цель и основание
Первая версия Licensr начинается с [модуля сертификации](../product/first-release-modules.md).
Нужен работающий HTTP API, через который Licensr аккредитует эмитента, эмитент
выпускает Master Certificate и сертификаты агентов, отзывает их, а любой может
проверить сертификат по UID. Требования — [FEAT-0003](../product/features/feat-0003-certificate-lifecycle.md),
устройство записей и объём MVP — [технический контекст](../architecture/technical-context.md).

## Сейчас → требуется
Сейчас продуктового кода нет. Требуется сервис, реализующий цепочку
**Issuer Accreditation → Master Certificate → Agent Certificate** в EAS на Base Sepolia
по правилам объёма MVP: только стандартный EAS, делегированная подпись эмитента,
проверка всей цепочки при чтении.

## Scope

**In:**
- Регистрация трёх схем EAS скриптом.
- HTTP API: аккредитация, отзыв аккредитации, Master Certificate, Agent Certificate,
  отзыв сертификатов, проверка по UID.
- Проверка, что сертификат агента выпускается только из отчёта с исходом `passed`.
- Скрипт эмитента для подписи выпуска и отзыва (EIP-712), чтобы пройти сценарий без UI.
- Сквозной тест на Base Sepolia по критериям ниже.

**Out:**
- Модуль аттестации и стенд: отчёт подаётся как тестовый JSON.
- Предъявление с подписанным HTTP-запросом, `nonce`, записи `Access Granted` и `Work Completed`
  ([FEAT-0004](../product/features/feat-0004-certificate-consumption.md)).
- UI, база данных, хранение отчётов, оплата, ENS, ERC-8004, продление, ротация ключей,
  собственные контракты и resolver, mainnet.

## Решения для MVP
Приняты в этой Story как самый простой вариант; пересматриваются после MVP.

| Тема | Решение |
|---|---|
| Стек | TypeScript, Node.js, `@ethereum-attestation-service/eas-sdk` |
| Сеть | Base Sepolia, стандартный контракт EAS |
| Форма | HTTP API сервис Licensr |
| Хранилище | Нет: источник истины — EAS |
| Ключи | Сервис хранит только ключ Licensr (env). Ключ эмитента у эмитента; сервис получает его подпись |
| Доступ | Аккредитация и её отзыв — по статическому admin-токену (env). Остальные записи защищены подписью эмитента |
| Область | Строка; совпадение области — точное равенство строк |
| `recipient` Agent Certificate | Адрес ключа предъявления сертификанта |
| Хеш отчёта | `keccak256` канонического JSON отчёта |

### Схемы EAS

| Запись | Подписант | `recipient` | Поля `data` | `refUID` |
|---|---|---|---|---|
| Issuer Accreditation | Licensr | Кошелёк эмитента | `string methodologyId, string scope` | — |
| Master Certificate | Эмитент | — | `string assessmentId, string assessmentVersion, bytes32 assessmentHash, string scope` | Accreditation |
| Agent Certificate | Эмитент | Ключ предъявления | `string agentId, bytes32 codeDigest, bytes32 reportHash` | Master Certificate |

Все записи `revocable: true`, срок — `expirationTime`.

### API

| Метод | Кто вызывает | Что делает |
|---|---|---|
| `POST /accreditations` | Licensr (admin) | Создаёт аккредитацию, возвращает UID |
| `POST /accreditations/:uid/revoke` | Licensr (admin) | Отзывает аккредитацию |
| `POST /master-certificates` | Эмитент | Принимает данные и подпись эмитента, отправляет `attestByDelegation`, возвращает UID |
| `POST /agent-certificates` | Эмитент | Принимает отчёт, данные и подпись; при `outcome != passed` отказ; иначе `attestByDelegation`, возвращает UID |
| `POST /revocations` | Эмитент | Принимает UID и подпись эмитента, отправляет `revokeByDelegation` |
| `GET /certificates/:uid/verify?scope=` | Кто угодно | Проверяет цепочку, возвращает статус и сведения |

Ответ проверки: `status` — `valid`, `expired`, `revoked`, `out_of_scope` или `invalid_chain`;
плюс эмитент, агент, версия аттестации, область, сроки и UID звеньев.
Для `expired` и `revoked` указывается, какое звено.

## Сценарии

1. Licensr аккредитует эмитента на методологию и область → UID аккредитации.
2. Эмитент подписывает Master Certificate на версию аттестации со ссылкой на аккредитацию → UID.
3. Эмитент подписывает Agent Certificate по отчёту `passed` со ссылкой на Master Certificate → UID.
4. Кто угодно проверяет UID и получает `valid` со сведениями.
5. Эмитент отзывает сертификат или Licensr отзывает аккредитацию → проверка возвращает `revoked`.

Правила проверки цепочки:
- звенья найдены, схемы ожидаемые, `refUID` ведут к аккредитации;
- аккредитацию подписал доверенный адрес Licensr из конфигурации;
- `attester` Master Certificate и Agent Certificate равен `recipient` аккредитации;
- ни одно звено не отозвано и не истекло;
- область Master Certificate равна области аккредитации; если передан `scope`, он равен им же.

Ошибки: неверная подпись эмитента, подпись не того адреса, несуществующий `refUID`,
отчёт без `passed` — отказ с понятной причиной, транзакция не отправляется.

## Критерии приёмки
- [ ] **[ac-full-chain-valid]** Дано, что Licensr аккредитовал эмитента, а эмитент выпустил Master Certificate. Когда эмитент выпускает сертификат агента по отчёту `passed` и его проверяют по UID, ответ — `valid` с эмитентом, агентом, версией аттестации и областью. Проверяет `FEAT-0003/ac-linked-parent-certificate`, `FEAT-0003/ac-independent-verification`.
- [ ] **[ac-not-passed]** Дано, что отчёт имеет исход `failed` или `insufficient_evidence`. Когда эмитент запрашивает выпуск, сервис отказывает и транзакцию не отправляет. Проверяет `FEAT-0003/ac-unsupported-issuance`.
- [ ] **[ac-no-accreditation]** Дано, что адрес не аккредитован или аккредитация отозвана. Когда он подписывает Master Certificate, сервис отказывает. Проверяет `FEAT-0003/ac-issuer-without-accreditation`.
- [ ] **[ac-revoked-agent]** Дано, что эмитент отозвал сертификат агента. Когда его проверяют, ответ — `revoked`. Проверяет `FEAT-0003/ac-revoked-status`.
- [ ] **[ac-revoked-chain]** Дано, что отозвана аккредитация или Master Certificate. Когда проверяют ранее выданный сертификат агента, ответ — `revoked` с указанием звена. Проверяет `FEAT-0003/ac-revoked-parent`.
- [ ] **[ac-expired]** Дано, что истёк срок любого звена. Когда проверяют сертификат, ответ — `expired` с указанием звена. Проверяет `FEAT-0003/expiry-and-revocation`.
- [ ] **[ac-wrong-scope]** Дано, что сертификат выдан в области A. Когда его проверяют с `scope=B`, ответ — `out_of_scope`. Проверяет `FEAT-0003/verifiable-claims`.
- [ ] **[ac-foreign-signer]** Дано, что Agent Certificate подписан не тем адресом, который аккредитован. Когда его проверяют, ответ — `invalid_chain`. Проверяет `FEAT-0003/issuer-accreditation`.

## Техническое влияние
- Новый каталог приложения (TypeScript), конфигурация через env: RPC Base Sepolia,
  ключ Licensr, admin-токен, UID схем.
- Внешняя зависимость: контракт EAS на Base Sepolia и RPC-провайдер.
- Ключ Licensr нужен с тестовым ETH на Base Sepolia для газа.
- Секреты только в env, не в репозитории.

## Влияние на документацию
- [development](../architecture/development.md): стек, команды установки, запуска и тестов — при реализации.
- [Технический контекст](../architecture/technical-context.md): выбранные стек, сеть и форма для модуля — в этом изменении.
- Контракт API: `architecture/contracts/` — при реализации, по таблице API выше.
- FEAT-0003: `availability` и `lifecycle` — только после проверки и выпуска.

## План Linear
Linear не подключён. Задачи не создаются; tracking ведётся в Git.

## Проверка
| AC | Результат | Evidence |
|---|---|---|
| STORY-0001/ac-full-chain-valid | not_run | Проверка ещё не выполнена |
| STORY-0001/ac-not-passed | not_run | Проверка ещё не выполнена |
| STORY-0001/ac-no-accreditation | not_run | Проверка ещё не выполнена |
| STORY-0001/ac-revoked-agent | not_run | Проверка ещё не выполнена |
| STORY-0001/ac-revoked-chain | not_run | Проверка ещё не выполнена |
| STORY-0001/ac-expired | not_run | Проверка ещё не выполнена |
| STORY-0001/ac-wrong-scope | not_run | Проверка ещё не выполнена |
| STORY-0001/ac-foreign-signer | not_run | Проверка ещё не выполнена |

## Выпуск и откат
Среда — Base Sepolia, только тестовые записи. Деплой сервиса не определён.
Откат: записи EAS неизменяемы; тестовые записи отзываются, схемы регистрируются заново при смене полей.

## Открытые вопросы
Неблокирующие:

Not decided: [service-hosting] Где запускаем сервис для демонстрации: локально или на хостинге?

Not decided: [report-format] Какой формат отчёта аттестации заменит тестовый JSON, когда появится модуль аттестации?

## Definition of Done
- [ ] Критерии проверены на Base Sepolia, evidence (UID записей, вывод тестов) сохранено.
- [ ] Требуемая документация обновлена.
- [ ] Результат принят, статус выпуска указан отдельно.

## Пакет изменения
Пока один файл. Реализация, PR и QA-прогоны добавляются ссылками.
