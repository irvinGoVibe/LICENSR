---
schema_version: 2
id: "NOTE-0008"
project: "licensr"
kind: "note"
title: "Логотип Licensr: геометрия, промежуточная версия v1"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/notes/attachments/logo-geometry-v1/index.html", "internal/notes/attachments/logo-geometry-v1/mark.svg", "internal/notes/attachments/logo-geometry-v1/mark-16.svg", "internal/notes/attachments/logo-geometry-v1/mark-24.svg", "internal/notes/attachments/logo-geometry-v1/mark-32.svg", "internal/notes/attachments/logo-geometry-v1/lockup.svg"]
approved_by: null
approval_ref: null
source_system: "file"
source_id: "licensr-logo-geometry-v1"
source_url: null
source_revision: "v1"
occurred_at: "2026-12-05"
feature_ids: []
---

# Логотип Licensr: геометрия, промежуточная версия v1

## Содержание источника

Промежуточный результат работы над знаком Licensr к хакатону ETHGlobal Agentic Markets 2026.
Знак не утверждён. Это дизайн-исследование: по [разделу Design](../../wiki/design/README.md)
оно остаётся в Notes до решения.

Знак развивает направление «Старт в углу»: треугольник запуска, открытая рамка,
большая звезда и печать в конце маршрута. В этой версии перестроена геометрия.

Основные размеры (холст 96 × 96 единиц):

- модуль сетки 4 единицы; на сетке стоят оси рамки и печати, габариты и основные узлы;
- рамка 6 единиц по горизонтали и 8 по вертикали, звезда 6, печать 2,5 (зрительная поправка веса);
- ось звезды на 2 единицы выше центра холста, острые концы выходят на 2 единицы за направляющие;
- для 16, 24 и 32 px нарисованы отдельные знаки в своих координатах, прямые края рамки
  стоят на целых пикселях; основной знак рассчитан на размер от 48 px;
- свободное поле 16 единиц (4 модуля) от видимых границ знака или связки;
- в связке со словом разрыв между знаком и надписью 20 единиц, высота прописной 48,
  её середина на уровне центра звезды;
- надпись: Mona Sans 2.0.27, вес 650, ширина 104, оптический размер 24, ручной кернинг
  пар Li −24, ic −8, ce +12, sr −12 (в 1000 единиц на em); буквы переведены в контуры;
- один контур с `currentColor` для светлого и тёмного фона.

Приёмы взяты из открытых руководств по знакам и иконкам:
[Apple HIG](https://developer.apple.com/design/human-interface-guidelines/icons),
[Google Material Design](https://m1.material.io/style/icons.html),
[IBM UI icons](https://www.ibm.com/design/language/iconography/ui-icons/design/),
[IBM 8-Bar](https://www.ibm.com/design/language/ibm-logos/8-bar/),
[Microsoft OpenType](https://learn.microsoft.com/en-us/typography/opentype/spec/ttch01),
[Mona Sans](https://github.com/github/mona-sans).

Проверено автором исследования: просмотр в Chrome при 1× на 16, 24, 32 и 48 px на светлом
и тёмном фоне; однобитная маска при пороге 128 совпала для чёрного и белого вариантов
во всех четырёх размерах. В 16 px держатся рамка и силуэт печати, звезда внутри печати
читается с 32 px.

Not decided: [logo-approval] утверждаем ли знак v1 как логотип Licensr.

Not decided: [logo-print-minimum] минимальный размер знака для печати не проверен.

Not decided: [logo-blind-recognition] слепая проверка узнаваемости знака не проводилась.

## Оригинал

- [index.html](logo-geometry-v1/index.html): конструктивный лист со всеми размерами, открывается в браузере;
- [mark.svg](logo-geometry-v1/mark.svg): основной знак;
- [mark-16.svg](logo-geometry-v1/mark-16.svg), [mark-24.svg](logo-geometry-v1/mark-24.svg),
  [mark-32.svg](logo-geometry-v1/mark-32.svg): знаки под малые размеры;
- [lockup.svg](logo-geometry-v1/lockup.svg): знак с надписью Licensr.

PNG-превью в Git не положены: по [правилу вложений](README.md) двоичные файлы хранятся
в Git LFS или внешнем хранилище, а ни то, ни другое для проекта пока не настроено.
Конструктивный лист показывает те же SVG.

Автор: команда EvalLens. Репозиторий публичный.
