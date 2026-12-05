---
schema_version: 2
id: "NOTE-0019"
project: "licensr"
kind: "note"
title: "Фирменный стиль Licensr: гайды, знаки и питч в новом оформлении, рабочая версия v1"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/wiki/design/brand/v1/brand-guidelines.html", "internal/wiki/design/brand/v1/logo-brand-guide.html", "internal/wiki/design/brand/v1/examples/index.html", "internal/wiki/design/brand/v1/title-studies/index.html", "internal/wiki/design/brand/v1/pitch-designed/deck-ru.html", "internal/wiki/design/brand/v1/pitch-designed/deck-en.html", "internal/wiki/design/brand/v1/pitch-designed/visual-toolkit.html"]
approved_by: null
approval_ref: null
source_system: "file"
source_id: "licensr-brand-v1"
source_url: null
source_revision: "v1"
occurred_at: "2026-12-05"
feature_ids: []
---

# Фирменный стиль Licensr: гайды, знаки и питч в новом оформлении, рабочая версия v1

## Содержание источника

Рабочий комплект фирменного стиля Licensr к хакатону ETHGlobal Agentic Markets 2026, собран 5 декабря 2026.
Комплект целиком не утверждён. Что согласовано Ярославом на 5 декабря:

- знак с чёрной надписью на светлом фоне;
- цветной логотип на бетоне для титульного слайда.

Not decided: [brand-orange-star] основная оранжевая звезда в знаке предложена в логобуке, но отдельно не утверждена.

Not decided: [brand-kit-approval] брендбук, логобук и новое оформление питча (22 слайда) целиком не приняты.

Геометрия знака описана в [заметке о геометрии](logo-geometry-v1.md) и [исследовании](../research/logo-geometry-research.md),
наблюдения по стилю в [исследовании фирменного стиля](../research/licensr-brand-research.md).

## Оригинал

Комплект перенесён в раздел Design: [internal/wiki/design/brand/v1](../../wiki/design/brand/v1/brand-guidelines.html).

Все файлы открываются в браузере без сети: шрифты, знаки и картинки встроены в HTML.

- [brand-guidelines.html](../../wiki/design/brand/v1/brand-guidelines.html): брендбук (цвета, типографика, сетка, примеры, исследование подачи смысла);
- [logo-brand-guide.html](../../wiki/design/brand/v1/logo-brand-guide.html): логобук, файлы знака для скачивания;
- [logos/](../../wiki/design/brand/v1/logos/): 14 SVG знака и связки, извлечены из логобука без перерисовки: чёрный, белый, цветной светлый и тёмный, отдельные знаки 16, 24 и 32 px;
- [examples/](../../wiki/design/brand/v1/examples/index.html): пять примеров применения: слайд, отчёт, интерфейс (светлый и тёмный), анонс;
- [title-studies/](../../wiki/design/brand/v1/title-studies/index.html): исследование титульного слайда, вариант «Слои» повлиял на итоговый титул;
- [pitch-designed/](../../wiki/design/brand/v1/pitch-designed/deck-ru.html): питч в новом оформлении, 22 слайда, [RU](../../wiki/design/brand/v1/pitch-designed/deck-ru.html) и [EN](../../wiki/design/brand/v1/pitch-designed/deck-en.html), общий стиль `pitch-edition.css`, [набор приёмов](../../wiki/design/brand/v1/pitch-designed/visual-toolkit.html);
- [style-handoff.md](../../wiki/design/brand/v1/style-handoff.md): правила оформления слайдов для следующих сессий.

Двоичные файлы в Git не положены: по [правилу вложений](README.md) они хранятся в Git LFS или внешнем хранилище,
а ни то, ни другое для проекта не настроено. Картинки, нужные HTML (скриншоты интерфейса, иллюстрации титула,
бетонный логотип титула), встроены в HTML в формате WebP; крупные иллюстрации титула уменьшены до 1600 px по ширине.
Не положены: PNG-превью, PDF примеров, PDF листов титула, цветовые пробы и отброшенные пробы слайдов.

PDF питча в новом оформлении получены из этих HTML 5 декабря 2026:

| Файл | Страниц | SHA-256 |
|---|---|---|
| Licensr-pitch-RU-designed.pdf | 22 | `a4945c3feb4314e91c7ec5c9543ce4e133bb3f1df49a1ecfab826e69405e7157` |
| Licensr-pitch-EN-designed.pdf | 22 | `c54d9842b9546ff0aafc0552142cad419606cba4fb9cda4fbf2928285aaa93ca` |

Тексты питча на момент сборки, статус демо и цифры сверяются с актуальной декой и документацией.
Автор: команда EvalLens. Репозиторий публичный.
