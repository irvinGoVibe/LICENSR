---
schema_version: 2
id: "NOTE-0004"
project: "licensr"
kind: "note"
title: "Мастер-класс ENS: ENSv2 — Identity for Apps, Agents & Beyond"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-04"
verified_at: null
sources: ["https://youtube.com/live/r5LvGGjNU3w"]
approved_by: null
approval_ref: null
source_system: "youtube"
source_id: "r5LvGGjNU3w"
source_url: "https://youtube.com/live/r5LvGGjNU3w"
source_revision: null
occurred_at: "2026-12-04"
feature_ids: []
---

# Мастер-класс ENS: ENSv2 — Identity for Apps, Agents & Beyond

## О встрече

- Формат: официальное мероприятие ETHGlobal на хакатоне Agentic Markets.
- Время: 4 декабря 2026, 10:00–10:30 по Торонто (15:00–15:30 UTC).
- Ведущие: Kevin Krone (ENS Labs) и Prem Makeig (Unruggable).
- Описание организаторов: введение в ENS как инфраструктуру идентичности
  для приложений и AI-агентов и что меняется в ENSv2.
- Запись: <https://youtube.com/live/r5LvGGjNU3w>.
- Чат мастер-класса в Git не сохранён; ответ Kevin ниже приведён по заметке
  участника команды.

## Что сказали ENS

### Наш вопрос и ответ в чате

Вопрос команды в чате: как в ENSv2 привязать к имени агента отзываемый сертификат?

- Вариант A: текстовые записи на имени агента (`io.evallens.certificate.*`)
  с подписью эмитента.
- Вариант B: у эмитента свой реестр, на каждого сертифицированного агента
  выпускается подимя (`agent.issuer.eth`), отзыв означает удаление подимени.
- Отдельно: работает ли ENSv2 на Sepolia.

Ответ Kevin (ENS Labs) в чате, 22:21:

> There's no recommended way really; be creative but make sure it works.
> Especially shield against replay attacks when you store credentials in ENS
> (e.g. ppl just copy-pasting a valid credential to their name).

Про Sepolia ответа не было. Ответ на вопрос в эфире в запись не попал:
запись обрывается.

### Из записи: ENSv2 (Kevin)

- У каждого уровня имён свой контракт. Владелец имени через фабрику
  VerifiableFactory разворачивает свой resolver (все записи имени) и, если нужно,
  свой реестр подимён (UserRegistry).
- Enhanced Access Control: можно выдать другому адресу право менять только одну
  конкретную запись. Kevin предупредил: надо понимать, что это гарантирует,
  а что нет.
- Выдача или отзыв ролей сжигает токен имени и выпускает его заново с новым
  token ID. На token ID не опираться, искать по имени.
- Агенты как пространство имён: `agent.name.eth`, `v1.agent.name.eth` и т.д.

### Из записи: записи агента (Prem)

- ENSIP-26: `agent-context` (что умеет агент) и endpoints (например MCP).
- ENSIP-25: `agent-registration`, проверяемая связь имени с реестром агентов
  (ERC-8004 или свой 721T, ERC-8048). Без неё имя в реестре не подтверждено.
- ENSIP-28: owned accounts, счета, которыми управляет агент.
- Text records (строка → строка) и data records (строка → байты): в data можно
  положить подписанный сертификат.
- ERC-8217 связывает 721T и ERC-8004.

### Призовой трек ENS

«Best integration of AI agents with ENSv2»: 1 место $2000, 2 место $1500,
3 место $1000, ещё одно призовое место $500.

## Выводы для Licensr (предложение, не решение)

- Готового стандарта привязки сертификата к ENS-имени нет, схему выбираем сами.
- Главный риск: повтор (replay). Чужой валидный сертификат копируют в записи
  своего имени.
- Защита для варианта A: в подписанное эмитентом содержимое входят namehash имени
  сертификанта, адрес или ключ сертификанта, версия аттестации и срок действия.
  Акцептор проверяет, что имя в подписи совпадает с тем, которое он резолвил,
  а при предъявлении сертификант подписывает вызов акцептора своим ключом.
- Вариант B защищён от копирования сам по себе: подимя пишет только эмитент
  в своём реестре.

Not decided: [ens-credential-binding] Как привязать сертификат к ENS-имени:
подписанные эмитентом записи на имени сертификанта (вариант A) или подимя
сертификанта в реестре эмитента, где отзыв означает удаление подимени (вариант B)?

Не проверено: работает ли ENSv2 на Sepolia. В чате ответа не было,
нужна проверка по документации или контрактам ENS.
