# Фирменный стиль

[Design](../README.md)

Комплекты фирменного стиля Licensr: брендбук, логобук, файлы знака и шаблоны носителей.
Текущий комплект добавляется отдельной версией рядом с прошлой, прошлая не переписывается.

| Версия | Содержание | Статус |
|---|---|---|
| [v2](v2/licensr-brandbook.html) | Текущий комплект от 5 декабря 2026: [брендбук RU](v2/licensr-brandbook.html) и [EN](v2/licensr-brandbook-en.html) с исходниками в `v2/brandbook/`, [логобук](v2/logobook/index.html), [шаблоны носителей](v2/licensr-brand-examples/). Основной знак «Старт в углу» утверждён 05.12.2026 | текущая версия, черновик |
| [v1](v1/brand-guidelines.html) | Рабочий комплект от 5 декабря 2026: брендбук, логобук, 14 SVG знака, примеры применения, питч в новом оформлении. Описание в [карточке комплекта](../../../notes/attachments/licensr-brand-v1.md) | прошлая версия, целиком не утверждена |

Двоичные оригиналы (PNG, PDF, архивы, шрифты) по [правилу вложений](../../../notes/attachments/README.md)
в Git не лежат. Для v2 они выложены в GitHub Release
[brand-v2-2026-12-05](https://github.com/irvinGoVibe/LICENSR/releases/tag/brand-v2-2026-12-05):

- `licensr-logo-pack-v1.0-2026-12-05.zip`, пакет логотипов v1.0 без видео и звука, SHA-256 `24f06140519d46d31d380dedc7498ba294bfd0c22102139cb01a4c1051addf65`;
- `licensr-brand-v2-binaries-2026-12-05.zip`, 228 файлов PNG, PDF, WebP, JPG и шрифтов с путями как в `v2/`, SHA-256 `f78be98566575d21e2010248ba8cb22ed55897d4f91d7873d1a7d38b91003edf`. Распакуйте его в `v2/`, чтобы страницы показали картинки и шрифты.

Видео, звук и мастер-файлы (интро знака и логотипа, анимации) не публикуются: они лежат на Google Drive команды, папка Licensr, доступ по запросу. В опубликованной копии нет плееров и ссылок на них.

## Файлы сайта и пакет логотипов v3 (6 декабря 2026)

С 6 декабря 2026 картинки и шрифты сайта (`services/landing/public`: PNG, JPG, WebP, TTF, WOFF2) тоже не лежат в Git.
Они в публичном хранилище Vercel Blob `licensr-site-media` с теми же относительными путями под префиксом `site/`:
`https://lvytuacwtmknqaov.public.blob.vercel-storage.com/site/<путь внутри public>`. Список файлов и размеры:
`services/landing/lib/site-media.json`. Inter на сайте подключён через `next/font/google`, Mona Sans берётся из Blob.

Пакет логотипов для скачивания выкладывается в GitHub Release
[brand-v3-2026-12-06](https://github.com/irvinGoVibe/LICENSR/releases/tag/brand-v3-2026-12-06) (релиз публикует Push Manager):

- `licensr-logo-pack-v1.0-2026-12-06.zip`, 271 файл в папке `files/` (SVG, PNG, PDF, ICO, `README.md`, `MANIFEST.md`), без видео и звука, SHA-256 `c086870c065c9e7baf8c089a5547c49c32df366adc7a49c996c3cf7b969aa673`;
- состав тот же, что у пакета v1.0 от 5 декабря: все файлы логобука с сайта совпадают с ним побайтно, архив пересобран;
- ссылка на файл после публикации: `https://github.com/irvinGoVibe/LICENSR/releases/download/brand-v3-2026-12-06/licensr-logo-pack-v1.0-2026-12-06.zip`.
