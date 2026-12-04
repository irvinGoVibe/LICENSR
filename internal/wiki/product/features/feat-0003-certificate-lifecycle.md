---
schema_version: 2
project: "licensr"
status: "draft"
authored_by: "agent"
owner: "IrvinJang"
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/notes/research/licensr-product-sources.md", "internal/wiki/product/glossary.md"]
lifecycle: "proposed"
availability: "unknown"
environment: null
release_ids: []
id: "FEAT-0003"
kind: "feature"
title: "Выпуск, проверка и отзыв сертификата"
aliases: ["Управление сертификатами"]
related_ids: ["FEAT-0002","FEAT-0004","DEC-0001","STORY-0002"]
---

# Выпуск, проверка и отзыв сертификата

Licensr аккредитует эмитента на выпуск Master Certificate в согласованной
области. Эмитент выпускает Master Certificate после подтверждения аккредитации.
После успешной аттестации он подписывает сертификат агента (Agent Certificate)
со ссылкой на Master Certificate. Акцептор может проверить происхождение,
область применения и актуальность сертификата.

## Сценарии и правила

- **[issuer-accreditation]** Эмитент выпускает Master Certificate в пределах полномочий, подтверждённых Licensr при аккредитации.
- **[parent-certificate-link]** Сертификат агента ссылается на Master Certificate подписавшего его эмитента.
- **[successful-evaluation]** Основанием для выдачи служит успешный отчёт по установленной версии аттестации.
- **[verifiable-claims]** При проверке можно установить эмитента, агента, версию аттестации, область применения и состояние сертификата.
- **[expiry-and-revocation]** Проверка различает действующий, истёкший и отозванный сертификат.
- **[subject-binding]** Сертификат агента содержит версию агента (хеш манифеста) и ключ предъявления, которым подписаны результаты аттестации.
- **[material-change]** Любое изменение манифеста агента — новая версия агента. Прежний сертификат её не покрывает; нужны новая аттестация и новый сертификат.
- **[chain-validity]** Сертификат агента действителен, только если действуют аккредитация эмитента и Master Certificate, на которые он ссылается.

## Acceptance

- **[ac-issuer-without-accreditation]** Дано, что Licensr ещё не подтвердил аккредитацию эмитента. Когда эмитент запрашивает выпуск Master Certificate, выпуск в Licensr недоступен. Проверяет `FEAT-0003/issuer-accreditation`.
- **[ac-linked-parent-certificate]** Дано, что аккредитованный эмитент выпустил Master Certificate, а отчёт Licensr подтверждает успешную аттестацию сертификанта. Когда эмитент подписывает сертификат агента, в записи можно найти соответствующий Master Certificate. Проверяет `FEAT-0003/parent-certificate-link`.
- **[ac-unsupported-issuance]** Дано, что отчёт не подтвердил прохождение аттестации. Когда запрашивают выпуск, сертификат на его основании не выдаётся. Проверяет `FEAT-0003/successful-evaluation`.
- **[ac-independent-verification]** Дано, что сертификат выдан. Когда его проверяет акцептор, он может установить эмитента, область, агента и версию аттестации. Проверяет `FEAT-0003/verifiable-claims`.
- **[ac-revoked-status]** Дано, что эмитент отозвал сертификат. Когда его проверяют, результат сообщает об отзыве. Проверяет `FEAT-0003/expiry-and-revocation`.
- **[ac-key-from-assessment]** Дано, что агент прошёл аттестацию с ключом предъявления K. Когда эмитент выпускает сертификат, его `recipient` равен адресу K. Проверяет `FEAT-0003/subject-binding`.
- **[ac-revoked-parent]** Дано, что Licensr отозвал аккредитацию эмитента или эмитент отозвал Master Certificate. Когда проверяют ранее выданный по ним сертификат агента, результат сообщает, что сертификат недействителен. Проверяет `FEAT-0003/chain-validity`.

## Реализация и открытые вопросы

Техническое предложение по записи EAS и её проверке описано в [техническом контексте](../../architecture/technical-context.md).
Проверка сертификата и допуск к работе описаны в [карточке акцептора](feat-0004-certificate-consumption.md).

`subject-binding` в MVP ([STORY-0002](../../stories/story-0002-agent-binding.md)): версию агента сервис считает сам
из манифеста v0, а ключ предъявления подтверждает подпись согласия держателя (EIP-712 `HolderConsent`).
Без верного согласия сертификат не выдаётся; выпустить его на чужой ключ нельзя. Связь ключа с прохождением
аттестации на стенде (`ac-key-from-assessment`) в MVP заменена этим согласием. Сертификаты ключа можно найти
публичным методом `GET /holders/:address/certificates` ([контракт API](../../architecture/contracts/certification-api.md)).

В MVP продления нет: новая версия агента или аттестации получает новый сертификат.
Объём MVP описан в [техническом контексте](../../architecture/technical-context.md).

Вопросы после MVP:

Что считается изменением агента, решено в [DEC-0001](../../decisions/dec-0001-agent-manifest-and-black-box-assessment.md): любое изменение манифеста.

Not decided: [post-issuance-monitoring] Как обнаружить, что агент после выдачи изменился или стал работать хуже порогов Master Certificate, и как это ведёт к отзыву? Манифест в MVP только заявлен, а модель провайдера может измениться без участия владельца.

Not decided: [issuer-and-revocation-authority] Как привязываются и меняются ключи эмитента?
