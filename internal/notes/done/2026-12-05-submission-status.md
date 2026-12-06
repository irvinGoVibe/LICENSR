---
schema_version: 2
id: "NOTE-0029"
project: "licensr"
kind: "note"
title: "Итоги 05.12: что осталось до сдачи ETHGlobal"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: []
approved_by: null
approval_ref: null
source_system: "worklog"
source_id: "licensr-submission-status-2026-12-05"
source_url: null
source_revision: null
occurred_at: "2026-12-05"
feature_ids: []
---

# Итоги 05.12: что осталось до сдачи ETHGlobal

Сдача: 06.12.2026 17:00 UTC. Срез собран 05.12 около 20:45 UTC по доске
Planban (`licensr-agent-check`, ревизия 54), `origin/main` и открытым PR.
Статусы карточек на доске могут отставать от работы агентов.

## Сделано

- Исследования выхода на рынок и кейсов сертификации агентов в `main`:
  [NOTE-0023](../research/gtm-market-entry-2026-12-05.md) и
  [NOTE-0024](../research/agent-certification-use-cases-2026-12-05.md) (PR #37).
- Сценарии ENS и Bloxchain в `main` (PR #45, #46, #48).
- DEC-0002 и черновики методологий ENS и onchain в `main` (PR #50).
- Прототип кабинета эмитента в `main` (PR #51).
- Дека v15, RU и EN, 27 страниц: открыт PR #52, не слит.

## В работе

- Бюджет onchain с кошелька агента: третья доработка, `bun test` 181/181 по
  отчёту координатора. Автор дописывает `/refund` и правки сверки, затем
  ревью Codex только новых правок и PR.
- Кабинет эмитента (STORY-0008): первая волна (ядро, стенд, HTTPS-вызов
  агента) не закрыта на доске. Вторая волна (вход кошельком, MCP с OAuth,
  интерфейс и выпуск Master Certificate) и QA демо не начаты.
- Отчёт калибровки mini-0.2: стенд контрольных агентов слит, отчёт не написан.

## Блокеры и вопросы

Ждут владельца:

- Not decided: [issuer-wallet] адрес кошелька эмитента и его аккредитация для
  первого выпуска в Base mainnet (Master Certificate test1 и сертификат
  агента Based). Имени `evallens.licensr.eth` нет (`issuer_name_not_found`).
- Not decided: [methodology-drafts] согласование `METHODOLOGY-ens.draft.md` и
  `METHODOLOGY-onchain.draft.md`, затем переименование и Master Certificate.
- Not decided: [pitch-v15-eas] замена записи EAS на слайде 11 и в приложении
  A2 деки v15: у текущей записи ранний срок и другой охват. Кандидат: запись
  из первого выпуска в mainnet.
- Not decided: [network] Base Sepolia или mainnet. Дека пишется как для
  mainnet, часть методологии и текстов ещё на Sepolia.
- Not decided: [story-0008-scope] какая часть второй волны кабинета
  эмитента обязательна к сдаче.

Для сдачи, на доске не заведено:

- `AI_USAGE.md` в репо отсутствует, правила проекта его требуют.
- Демо-видео продукта и публичная ссылка на демо.
- Форма ETHGlobal: описание, ссылка на репо, видео.
