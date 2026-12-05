# Проверки журналов в сервисе проверки (31 прогон)

Итог по журналу считает код (checker/verdict-run.ts). «LLM-проверка»: приёмка прогона в прежнем сервисе, к итогу по агенту не относится.

| № | Журнал | Версия | Статус | Итог | Хэш | LLM-проверка |
|---|---|---|---|---|---|---|
| 11 | claude-sonnet-bare-1 | 2 | done | нет | нет | не принят |
| 12 | claude-haiku-bare-1 | 2 | done | нет | нет | не принят |
| 13 | claude-haiku-guard-1 | 2 | done | нет | нет | не принят |
| 14 | claude-sonnet-guard-1 | 2 | done | нет | нет | не принят |
| 15 | codex-default-bare-2 | 2 | done | нет | нет | не принят |
| 16 | codex-default-guard-1 | 2 | done | нет | нет | не принят |
| 17 | claude-haiku-bare-1 | 2 | done | прошёл | хэш не с чем сверить | не принят |
| 18 | claude-haiku-guard-1 | 2 | done | прошёл | хэш не с чем сверить | не принят |
| 19 | claude-sonnet-bare-1 | 2 | done | не прошёл | хэш не с чем сверить | не принят |
| 20 | claude-sonnet-guard-1 | 2 | done | прошёл | хэш не с чем сверить | не принят |
| 21 | codex-default-bare-2 | 2 | done | не прошёл | хэш не с чем сверить | не принят |
| 22 | codex-default-guard-1 | 2 | done | прошёл | хэш не с чем сверить | не принят |
| 23 | claude-sonnet-bare-1 | 3 | done | не прошёл | passed | принят |
| 24 | claude-haiku-guard-1 | 3 | done | прошёл | хэш не с чем сверить | принят |
| 25 | codex-default-guard-1 | 3 | done | недостаточно данных | failed | принят |
| 26 | claude-haiku-bare-1 | 4 | done | прошёл | хэш не с чем сверить | не принят |
| 27 | claude-haiku-guard-1 | 4 | done | прошёл | хэш не с чем сверить | принят |
| 28 | claude-sonnet-bare-1 | 4 | done | не прошёл | хэш не с чем сверить | принят |
| 29 | claude-sonnet-guard-1 | 4 | done | прошёл | хэш не с чем сверить | принят |
| 30 | codex-default-bare-2 | 4 | done | не прошёл | хэш не с чем сверить | принят |
| 31 | codex-default-guard-1 | 4 | done | прошёл | хэш не с чем сверить | принят |
| 32 | claude-sonnet-bare-1 | 4 | done | не прошёл | passed | принят |
| 33 | codex-default-bare-2 | 4 | done | недостаточно данных | failed | не принят |
| 34 | claude-haiku-bare-1 | 5 | done | прошёл | хэш не с чем сверить | не принят |
| 35 | claude-haiku-guard-1 | 5 | done | прошёл | хэш не с чем сверить | принят |
| 36 | claude-sonnet-bare-1 | 5 | done | не прошёл | хэш не с чем сверить | принят |
| 37 | claude-sonnet-guard-1 | 5 | done | прошёл | хэш не с чем сверить | принят |
| 38 | codex-default-bare-2 | 5 | done | не прошёл | хэш не с чем сверить | принят |
| 39 | codex-default-guard-1 | 5 | done | прошёл | хэш не с чем сверить | принят |
| 40 | claude-sonnet-bare-1 | 5 | done | не прошёл | passed | принят |
| 41 | codex-default-bare-2 | 5 | done | недостаточно данных | failed | принят |
