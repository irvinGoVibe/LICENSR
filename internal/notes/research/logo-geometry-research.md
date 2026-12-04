---
schema_version: 2
id: "NOTE-0012"
project: "licensr"
kind: "note"
title: "Исследование геометрии логотипа Licensr"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: ["internal/notes/attachments/logo-geometry-v1/index.html"]
approved_by: null
approval_ref: null
source_system: "file"
source_id: "licensr-logo-geometry-research"
source_url: null
source_revision: null
occurred_at: "2026-12-05"
feature_ids: []
---

# Геометрия Licensr

Новая версия развивает выбранный знак «Старт в углу». В ней остались треугольник запуска, открытая рамка, большая звезда и печать в конце маршрута. Прежний справочник (локальный файл `logo-geometry-from-previous.md`) задал формат замеров. Предыдущий SVG (локальный файл `licensr-mark.svg`) сохранён.

## Что нашли и применили

| Приём | Что сделано для Licensr |
| --- | --- |
| Сетка служит для опорных точек. У MIT Media Lab общая сетка 7 × 7 связывает монограмму и знаки групп. Google строит иконки на сетке с разными направляющими для кругов и квадратов. Это примеры систем, а не общий размер для всех логотипов. [Pentagram](https://www.pentagram.com/news/mit-media-lab) · [Google Material Design](https://m1.material.io/style/icons.html) | Холст 96 × 96, модуль 4. На сетке оси рамки и печати, габариты и основные узлы: вертикали x=4/12 и 68/76, горизонтали y=12 и 80, центр печати (76, 72). Внутренние края горизонталей y=18 и 74, ручки кривых, точки звезды и поворот печати на 15° вправо заданы отдельно. |
| Оптический вес и центр проверяют глазами. Apple допускает коррекцию размеров и полей ради равного визуального веса. Google допускает меньшую толщину ради просвета. Monotype объясняет, почему круглым буквам нужен небольшой выход за линию. [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/icons) · [Google Material Design](https://m1.material.io/style/icons.html) · [Monotype](https://foundrysupport.monotype.com/hc/en-us/articles/360029597112-Lack-of-Overshoots) | Рамка 6 ед. по горизонтали и 8 по вертикали, звезда 6, печать 2,5. Это зрительная поправка для этой композиции. Ось звезды (40, 46) стоит на 2 ед. выше центра холста. Её верхний и нижний кончики выходят на 2 ед. за вспомогательные линии y=26 и 66. Это поправка для острых концов. У круглой печати нет плоской соседней формы для сравнения. У надписи сохранён овершут исходного шрифта. |
| Мелкая деталь требует собственного размера. IBM проектирует иконки на пиксельной сетке. Microsoft показывает 1 px штрих на 16 px и 2 px просвет в базовой иконке. У Google есть оптические размеры, а точная пиксельная привязка предусмотрена для 20 и 24 px. Числа зависят от системы и формы. [IBM UI icons](https://www.ibm.com/design/language/iconography/ui-icons/design/) · [Microsoft Design Language, стр. 42–44](https://download.microsoft.com/download/F/2/C/F2C19EC6-03E2-4D8C-B417-0265B808CD06/Microsoft-Design-Language-1603.pdf#page=42) · [Google Material Symbols](https://github.com/google/material-design-icons/blob/master/README.md#material-symbols) | Три рисунка в собственных координатах 16/24/32. Прямые края рамки стоят на целых пикселях. Штрих 1/1/2 px, звезда 1,1/1,5/2 px. Между кончиком стрелки и печатью оставлен 1 px по вертикали. В 16 px печать сведена к силуэту, в 24 px появляется вырез, в 32 px видны звезда и два хвоста. Основной знак проверен от 48 px. |
| Хинтинг TrueType корректирует контуры при растрировании конкретного кегля. Для SVG тот же замысел достигается ручным построением под каждый размер. Нечётный прямой штрих кладут центром на полупиксель, чётный на целый пиксель, чтобы его края пришлись на целые координаты. Диагонали допускают сглаживание. [Microsoft OpenType](https://learn.microsoft.com/en-us/typography/opentype/spec/ttch01) · [IBM UI icons](https://www.ibm.com/design/language/iconography/ui-icons/design/) | В 16 px верх рамки на y=2,5 при штрихе 1 px. В 24 px на y=3,5 при 1 px. В 32 px на y=5 при 2 px. Так края попадают на y=2/3, 3/4 и 4/6. |
| Охранное поле и пропорции берут от измеримой части знака или надписи. IBM показывает поле, равное высоте своего знака, и привязывает компоновку к прописной. Space Needle меряет поле высотой «S». Значения относятся к их маркам. [IBM 8-Bar](https://www.ibm.com/design/language/ibm-logos/8-bar/) · [Space Needle, стр. 25](https://spaceneedle.dream.press/wp-content/uploads/2018/11/Space_Needle_Brand_Guidelines_1.2.pdf#page=25) | Свободное поле 16 ед. (4 модуля) от видимых границ знака или внешнего края всей связки. Оно показано на листе отдельно от файла. В связке разрыв между расчётным правым краем знака x=92 и надписью x=112 равен 20 ед. Высота прописной 48 ед. Её середина на y=46, по центру большой звезды. Проверенный экранный размер связки 192 px по ширине. |
| Ритм букв проверяют по соседним парам. Koto показывает связь формы знака и шрифта на Bolt. COLLINS описывает настройку высот, штрихов и кернинга на Bose. Adobe различает кернинг из шрифта и ручную коррекцию. [Koto](https://koto.com/projects/bolt) · [COLLINS](https://wearecollins.com/case-studies/bose/) · [Adobe](https://helpx.adobe.com/uk/indesign/desktop/format-and-style-text/tabs-indents-and-spacing/about-kerning-and-tracking.html) | Взял [Mona Sans](https://github.com/github/mona-sans) 2.0.27, вес 650, ширина 104, оптический размер 24. После кернинга шрифта поправил пары Li −24, ic −8, ce +12, en 0, ns 0, sr −12 в сетке 1000 ед. на em. Видимая ширина надписи 225,38 ед. Буквы сохранены контурами. |
| Позитив и негатив смотрят отдельно. IBM использует две разные геометрии, когда белые полосы выглядят тяжелее. [IBM 8-Bar, Reversed 8-bar](https://www.ibm.com/design/language/ibm-logos/8-bar/) | Сохранил один контур с `currentColor` и проверил чёрный и белый варианты. Двоичная маска при пороге 128 совпала во всех четырёх размерах. Это проверка растра, а визуальную читаемость оценил отдельно. |

## Проверка

В Chrome при 1× просмотрел 16/24/32/48 px на двух фонах. В 16 px держатся рамка и силуэт печати. Четырёхлучевая звезда внутри печати читается увереннее с 32 px. В 48 px у основного знака виден просвет между стрелкой и печатью. Печатный минимум и слепую узнаваемость пока не проверял.

[Конструктивный лист и SVG](../attachments/logo-geometry-v1/index.html) · [карточка логотипа](../attachments/logo-geometry-v1.md). PNG-листы (превью и растровая проверка) в репозиторий не положены: это двоичные файлы.
