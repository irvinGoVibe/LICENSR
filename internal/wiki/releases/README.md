# Выпуски

[Шаблон](_template.md) фиксирует commit/tag, среду, доступность и проверки.
Один документ относится к одному выпуску/среде.
`release_state`: planned / deployed / verified / rolled_back.

CI pass, merge и Linear Done не заменяют deployment evidence.
Verified release подтверждает доступность Feature только в указанной среде.
Rollback фиксируется отдельным событием и отражается в текущем описании.

## Релизный пакет

Для сложного выпуска допустима папка rel-NNNN/index.md по шаблону Release.
regression.md — reference с уникальным DOC ID и related_ids Release, по
[общему шаблону](../_template.md). Здесь — проверки взаимодействия Stories и
общих путей; детальные QA-прогоны остаются в Stories и связываются ссылками.
Существующие плоские документы сохраняются. Новая сборка требует явного указания
повторных проверок. После verified актуализируется описание Feature для среды;
при rolled_back доступность также пересматривается.
