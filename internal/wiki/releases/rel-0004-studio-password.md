---
schema_version: 2
id: "REL-0004"
project: "licensr"
kind: "release"
title: "Studio: кабинет двух методик и пароль эмитента"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-06"
verified_at: "2026-12-06"
sources: ["services/studio-web/SCOPE.md", "services/issuer-workspace/README.md"]
approved_by: null
approval_ref: null
release_state: "verified"
environment: "production"
commit: "9d24e7c9e33baf980b29c7220a52318f4629bb89"
deployed_at: "2026-12-06T12:48:55Z"
feature_ids: []
story_ids: ["STORY-0008"]
evidence: ["https://licensr.evallens.io/studio", "https://licensr.evallens.io/studio/projects/workflows"]
related_ids: []
---

# Кабинет Studio и пароль эмитента

В кабинете доступны x402 Spending Check, SpendGuard on Bloxchain, Agent Inbox и Certificates. Владелец существующего кабинета может задать логин и пароль в сессии кошелька. Повторный вход по паролю открывает кабинет этого же адреса. [Описание Studio](../../../services/studio-web/SCOPE.md).

Архив выпуска на сервере — `/srv/licensr/releases/20261206T124802Z-studio-197b13cc9b/release.tgz`. SHA-256 — `197b13cc9baa0d7287e9edd4eae5cd905623b9a16c4bbb705c409dfb4daad694`. Поле `commit` указывает базу рабочего дерева. Точную сборку с локальными изменениями идентифицирует SHA-256 архива. На VPS проверены контрольные суммы файлов и целостность резервной копии SQLite до переключения.

На публичном домене временный кошелёк прошёл вход по подписи, настройку пароля, выход, вход по паролю и чтение кабинета. Адрес сессии совпал с адресом подписанта. Обе методики вернули результаты. Попытка задать пароль из парольной сессии вернула 403, а завершённая сессия — 401. Временные записи авторизации удалены. В обычном Safari открытая сессия показала **Set Studio password**. Пароль владельца задаёт сам владелец.

В каталоге выпуска сохранены предыдущие статика и код сервиса, файл описи и резервная копия базы. Для возврата к коду до парольного входа следует остановить сервис, отозвать действующие парольные сессии и восстановить предыдущие код и статику с сохранением текущих данных. Фактический откат не выполнялся.
