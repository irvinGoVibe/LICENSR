# Stories — пакет изменения

Новая сложная Story: story-NNNN-short-name/index.md по [шаблону](_template.md).
Небольшая Story может остаться одним story-NNNN-short-name.md. Старые пути и IDs
не меняются без необходимости; ссылки сохраняются. Один пакет имеет одну Story-сущность.

[Полная структура](../processes/documentation-structure.md) ·
[Рабочий цикл](../processes/process.md) · [Хранение артефактов](../processes/artifacts.md).

index.md содержит цель, scope, feature_ids, AC, текущий этап в тексте и навигацию.
Статусы approval, delivery и release остаются отдельными; новых enum не вводится.
Spec и plan добавляются для сложной работы, решения и реестр — при наличии материалов.
HTML-итерации и небольшие ресурсы находятся в design/iteration-NN/; общие UI-правила
живут в Design. Реализация — ссылки на app PR и commits. QA — отдельные прогоны.

Вспомогательные содержательные Markdown-документы имеют kind reference и собственный
DOC ID; related_ids связывает их со Story. Формы:
- [Реестр артефактов](templates/artifacts/_template.md)
- [Review дизайн-итерации](templates/design-review/_template.md)
- [Согласования и локальные решения](templates/decisions/_template.md)
- [Прогон QA](templates/qa-run/_template.md)

Для spec, plan и QA plan используй [общий шаблон](../_template.md).
README служит навигацией, не заменяет документы с требованиями и evidence.

feature_ids содержит все Features, primary_feature — одну из них. Maintenance
без Feature требует feature_exemption. Связи принадлежат Story; обратные индексы
выводятся из них. При подключённом Linear delivery_status — snapshot с
execution_synced_at; без Linear tracking ведётся в Git. Завершённый пакет сохраняется.

- [Кабинет эмитента Licensr. MVP](story-0008-issuer-workspace-mvp/index.md) (STORY-0008, черновик).
