---
schema_version: 2
id: "REL-0007"
project: "licensr"
kind: "release"
title: "Выбор программы без переключателя проектов"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["services/studio-web/SCOPE.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "9d24e7c9e33baf980b29c7220a52318f4629bb89"
deployed_at: "2026-12-06T14:00:24Z"
feature_ids: ["FEAT-0001"]
story_ids: ["STORY-0008"]
evidence: ["https://licensr.evallens.io/studio/"]
related_ids: []
---

# Выбор программы без переключателя проектов

В Workflows выбор делается через три карточки программ. Убран список Issuer project. Открытие связанного проекта из заявки доступно через View workflow в Agent Inbox.

Поле `commit` указывает базу рабочего дерева. Выпущенные файлы перечислены в архиве `studio-programme-picker-08de1dd6126c`, SHA-256 `08de1dd6126cd2eccbfd92cdb8a092cccd5412d3332cff0e9ac1702d768eefb4`. SHA-256 публичного `index.html` совпал с активным файлом `b30c03d760cd3b73fb0b91e4d40665593ba0b1d2705b931fa9d821afd6f10526`.

Статическая сборка и проверка TypeScript прошли. В JavaScript, отданном публичной страницей, найдены три программы, подпись переключателя проектов отсутствует. Браузерная сессия владельца не входила в проверку. Для отката предыдущая статика хранится в каталоге выпуска `previous-studio`.
