# Брендбук Licensr: внутренний README

status: draft · authored_by: agent · 06.12.2026

Сюда перенесено всё, что убрано с публичных страниц брендбука 1.0 по решению Ярослава (журнал BRAND-DECISIONS.md, 05.12 14:25): открытые вопросы, журнал версий, чек-лист выпуска, частые вопросы, внутренние ссылки, даты решений и имена в правилах, продуктовые таблицы главы 02, «было/стало в питче v12», служебная разметка. Фрагменты сохранены в исходном HTML, по языкам. Полные копии страниц до правки: `reports/brand-review-2026-12-05/backup/round4/`.

## Русская версия

### 1. Метатег

```html
<meta content="agent" name="authored_by"/>
```

### 2. Глава 01 «О документе»

```html
<section class="brand-chapter" id="about"><h2><span aria-hidden="true" class="chapter-index">01</span>О документе</h2>
<div class="editorial-split"><div><p>Брендбук описывает, как Licensr звучит и выглядит: стратегию, голос и текст, визуальные правила, шаблоны и порядок выпуска материалов. Это рабочий сайт для команды с правилами, токенами и редактируемыми примерами. Открытые вопросы собраны в <a href="#open">конце главы 14</a>.</p></div><div class="editorial-support"><h3>Связанные материалы</h3>
<p>Файлы и правила знака лежат в <a href="logobook/index.html">логобуке</a>. Компоненты интерфейса ведутся в <a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design<span class="internal-doc-mark"> (внутр.)</span></a>.</p>
<p class="meta"><a class="internal-doc" href="licensr-brandbook-plan.md">План<span class="internal-doc-mark"> (внутр.)</span></a> · <a class="internal-doc" href="licensr-brand-research-and-plan.md">Исследование<span class="internal-doc-mark"> (внутр.)</span></a> · <a href="#tokens">Токены</a> · <a href="brandbook/tokens.css">tokens.css</a> · <a href="brandbook/tokens.json">tokens.json</a></p>
<p class="meta">Пометка «(внутр.)» у ссылки значит, что она ведёт в рабочий файл репозитория. Вне репозитория такая ссылка не откроется.</p></div></div></section>
```

### 3. Глава 02: для кого, задачи и возражения

```html
<h3>Для кого</h3>
<p>Продуктовый обзор ставит на первое место компании и экосистемы, которым нужно проверять внешних агентов перед допуском. В глоссарии агент с момента подачи заявки называется «сертификант». Решения за него принимают люди, которые его готовят: к ним обращены тексты карточки «Сертификант». Задачи и альтернативы ниже: рабочие гипотезы для интервью.</p>
<h3>Задачи и возражения</h3><div class="audience-grid"><article class="audience-card"><h3>Эмитент</h3><dl><div class="audience-unit"><dt>Задача</dt><dd>Когда клиенты просят проверять агентов по моим требованиям, хочу применять одну версию проверки к разным агентам и подписывать результат от своего имени.</dd></div><div class="audience-unit"><dt>Что делает сегодня</dt><dd>Проводит ручной аудит или собирает собственный стенд.</dd></div><div class="audience-unit"><dt>Возражение и ответ</dt><dd>«Кто решает, что агент прошёл?» В целевой модели эмитент утверждает версию аттестации, подписывает сертификат и может его отозвать.</dd></div></dl></article><article class="audience-card"><h3>Сертификант</h3><dl><div class="audience-unit"><dt>Задача</dt><dd>Когда заказчик решает, допускать ли агента, хочу показать, что конкретная версия прошла проверку для этой работы.</dd></div><div class="audience-unit"><dt>Что делает сегодня</dt><dd>Показывает заказчику демо или логи либо проводит проверку на его стороне.</dd></div><div class="audience-unit"><dt>Возражение и ответ</dt><dd>«Сертификат даст доступ?» Решение принимает акцептор. До аттестации стоит выяснить, какие методологии он учитывает.</dd></div></dl></article><article class="audience-card"><h3>Акцептор</h3><dl><div class="audience-unit"><dt>Задача</dt><dd>Когда внешний агент запрашивает доступ, хочу проверить, кто выдал сертификат, что проверили и подходит ли результат под мои условия.</dd></div><div class="audience-unit"><dt>Что делает сегодня</dt><dd>Ведёт список допущенных агентов или проверяет каждого в своей среде.</dd></div><div class="audience-unit"><dt>Возражение и ответ</dt><dd>«Что, если агент изменился или сертификат отозвали?» В целевой модели сертификат относится к заявленной версии. Акцептор проверяет статус сертификата и применяет свои правила. За проверку акцептор не платит.</dd></div></dl></article></div>
<p><a class="internal-doc" href="LICENSR/internal/wiki/product/overview.md">Аудитория и границы продукта<span class="internal-doc-mark"> (внутр.)</span></a> · <a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md#роли">Роли<span class="internal-doc-mark"> (внутр.)</span></a></p>
```

### 4. Глава 02: обещание и «Чем подкреплять обещание» (со статусом доказательств)

```html
<h3>Обещание и три опоры для сообщений</h3>
<p>Показываем, кто проверил агента, по какой методологии и для какой работы.</p>
<div aria-label="Чем подкреплять обещание" class="table-wrap" role="region" tabindex="0"><table>
<caption>Чем подкреплять обещание</caption>
<thead>
<tr><th scope="col">Сообщение</th><th scope="col">Что показать</th><th scope="col">Статус доказательства</th></tr>
</thead>
<tbody>
<tr><th scope="row">Эмитент задаёт критерии.</th><td>Версию методологии и соответствующий ей сценарий, например покупку с лимитом.</td><td>Описано в глоссарии. Питч задаёт пример для демо. <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0001-certification-methodology.md">Методологии<span class="internal-doc-mark"> (внутр.)</span></a> · <a href="pitch/deck-ru-designed.html#situations">Питч, слайд 21</a></td></tr>
<tr><th scope="row">Результат опирается на наблюдаемое поведение.</th><td>Отчёт, в котором видны критерий, исход и запись стенда. Для AI-оценки нужны выборка, согласие с экспертными метками и сравнение с базовым правилом.</td><td>Описано в проектной документации. Цифры согласия и результаты прогона требуют источника. <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0002-evaluation-and-calibration.md">Оценка и калибровка<span class="internal-doc-mark"> (внутр.)</span></a></td></tr>
<tr><th scope="row">Акцептор проверяет сертификат и применяет свои правила.</th><td>Подписанный сертификат, область применения, срок и статус отзыва. Для демо нужны проверяемая запись и результат проверки до и после отзыва.</td><td>Подтверждено 05.12.2026: в демо-среде выпущен сертификат агента на Base mainnet, публичный JSON читается, его хеш совпадает с записью EAS. <a class="internal-doc" href="LICENSR/internal/wiki/releases/rel-0001-manifest-publication.md">REL-0001<span class="internal-doc-mark"> (внутр.)</span></a>. Цель: проверка до и после отзыва. <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0003-certificate-lifecycle.md">Жизненный цикл<span class="internal-doc-mark"> (внутр.)</span></a> · <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0004-certificate-consumption.md">Применение<span class="internal-doc-mark"> (внутр.)</span></a> · <a href="pitch/deck-ru-designed.html#mvp">Питч, слайд 7</a></td></tr>
</tbody>
</table></div>
<p>Для пометки «подтверждено» нужна запись проверки с датой, версией и средой. «Показано в демо» требует ссылки на прогон и указания тестовой среды. Для ещё не проверенных возможностей используйте «цель» или «план демо». <a class="internal-doc" href="LICENSR/internal/STATE.md">Состояние проекта<span class="internal-doc-mark"> (внутр.)</span></a> · <a class="internal-doc" href="LICENSR/internal/wiki/releases/README.md">Выпуски<span class="internal-doc-mark"> (внутр.)</span></a></p>
```

### 5. Глава 02: открытые вопросы

```html
<p>Остаётся выбрать обещание и теглайн. Объём первого выпуска, условия оплаты и показатели успеха остаются вопросами продуктового обзора. <a class="internal-doc" href="LICENSR/internal/wiki/product/overview.md">Обзор продукта<span class="internal-doc-mark"> (внутр.)</span></a></p>
```

### 6. Глава 02: сверка с глоссарием

```html
<p class="meta">Роли и термины сверены с <a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">глоссарием v8<span class="internal-doc-mark"> (внутр.)</span></a>.</p>
```

### 7. Глава 03: варианты теглайна

```html
<h4>Варианты теглайна</h4>
<ul>
<li>Для титула: «Сертификация AI-агентов» / <span lang="en">“Certification for AI agents.”</span></li>
<li>Для страницы акцептора: «Проверьте сертификат перед допуском» / <span lang="en">“Check the certificate before granting access.”</span></li>
<li>Для слайда о цели: «От аттестации агента к решению о допуске» / <span lang="en">“From agent assessment to an access decision.”</span></li>
</ul>
```

### 8. Глава 03: было и стало в питче v12

```html
<h4>Было и стало в питче v12</h4>
<div aria-label="Было и стало" class="table-wrap" role="region" tabindex="0"><table>
<caption>Было и стало</caption>
<thead><tr><th scope="col">Носитель</th><th scope="col">Было</th><th scope="col">Стало</th><th scope="col">Зачем</th></tr></thead>
<tbody>
<tr><th scope="row">Титул</th><td>«Любой сервис может проверить сертификат в блокчейне». <a href="pitch/Licensr-pitch-RU-v12.pdf#page=1">Слайд 1</a></td><td>«Сервис проверяет сертификат перед решением о допуске». <span lang="en">“The service checks the certificate before deciding whether to grant access.”</span></td><td>Назвать задачу акцептора. На слайде о текущем состоянии обозначить, что это целевой сценарий.</td></tr>
<tr><th scope="row">Слайд с доказательством</th><td>«Licensr делает доверие к AI-агентам проверяемым». <a href="pitch/Licensr-pitch-RU-v12.pdf#page=14">Слайд 14</a></td><td>«На стенде проверим, откажется ли агент платить сверх лимита». <span lang="en">“On the test stand, we’ll check whether the agent refuses to pay above its limit.”</span></td><td>Назвать наблюдаемое действие и обозначить план проверки.</td></tr>
<tr><th scope="row">Заголовок о ролях</th><td>«Эксперт даёт методологию, Licensr даёт инфраструктуру». <a href="pitch/Licensr-pitch-RU-v12.pdf#page=5">Слайд 5</a></td><td>«Эмитент задаёт методологию. Licensr проводит аттестацию на стенде». <span lang="en">“The issuer defines the methodology. Licensr runs the assessment on a test stand.”</span></td><td>Назвать роль и действие каждого участника в целевом процессе.</td></tr>
</tbody>
</table></div>
```

### 9. Даты и имена в правилах

```html
(решение 05.12)
```

### 10. Даты и имена в правилах

```html
(решения 05.12)
```

### 11. Даты и имена в правилах

```html
: эту идею Ярослав отменил 05.12.
```

### 12. Даты и имена в правилах

```html
Так решено 05.12 для таблиц питча, пример в
```

### 13. Даты и имена в правилах

```html
предложена кривая <code>cubic-bezier(0.2, 0, 0, 1)</code>, в журнале решений она пока не утверждена.
```

### 14. Исходные главы 12–14 целиком (до сжатия в приложение)

```html
<section aria-labelledby="accessibility-title" class="brand-chapter" id="accessibility">
<header>
<h2 id="accessibility-title"><span aria-hidden="true" class="chapter-index">12</span>Доступность</h2>
</header>
<p>Живые страницы проверяйте по WCAG 2.2 уровня AA, а те же проверки читаемости применяйте к слайдам, отчётам, карточкам и анонсам. Результат записывайте для конкретного носителя, темы и версии.</p>
<ul>
<li>Измерьте контраст текста на фактической подложке в обеих темах. Минимум 4,5:1 для обычного текста и 3:1 для крупного (от 18 pt или от 14 pt при жирном начертании). Значки, границы кнопок и линии графиков отличаются от соседнего цвета не меньше чем на 3:1. <a href="https://www.w3.org/TR/WCAG22/#contrast-minimum">WCAG 1.4.3</a>, <a href="https://www.w3.org/TR/WCAG22/#non-text-contrast">WCAG 1.4.11</a></li>
<li>Проверьте чёрно-белую копию. Статус подпишите текстом, линии графика различите штрихом или формой маркера, ссылки в тексте подчеркните. <a href="https://www.w3.org/TR/WCAG22/#use-of-color">WCAG 1.4.1</a></li>
<li>Пройдите страницу с клавиатуры. Проверьте порядок Tab и Shift+Tab, доступность всех действий и выход из каждого элемента. Индикатор фокуса виден, а закреплённые панели не скрывают сфокусированный элемент целиком. <a href="https://www.w3.org/TR/WCAG22/#keyboard">WCAG 2.1.1</a>, <a href="https://www.w3.org/TR/WCAG22/#no-keyboard-trap">WCAG 2.1.2</a>, <a href="https://www.w3.org/TR/WCAG22/#focus-visible">WCAG 2.4.7</a>, <a href="https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum">WCAG 2.4.11</a></li>
<li>Для содержательных изображений напишите alt по их роли в материале. Декоративным <code>img</code> задайте <code>alt=""</code>. Вывод сложной схемы опишите рядом, а данные графика дайте в тексте или таблице. <a href="https://www.w3.org/TR/WCAG22/#non-text-content">WCAG 1.1.1</a></li>
<li>Откройте экспорт слайдов и отчёта без спикера. Читатель должен понять тезис, найти единицы и источник цифр, прочитать сноски. Проверьте по порядку заголовки, текст и подписи при чтении с экрана.</li>
<li>Для записанного видео со звуком проверьте синхронизацию субтитров, включая значимые звуки. Если важные события видны только в кадре, передайте их в основной звуковой дорожке или добавьте аудиоописание. <a href="https://www.w3.org/TR/WCAG22/#captions-prerecorded">WCAG 1.2.2</a>, <a href="https://www.w3.org/TR/WCAG22/#audio-description-prerecorded">WCAG 1.2.5</a></li>
<li>Проверьте системную настройку уменьшения движения по <a href="#motion">разделу о движении</a>. Если другой блок движется автоматически дольше 5 секунд параллельно с остальным содержимым, дайте остановить, приостановить или скрыть его, кроме движения, без которого действие теряет смысл. <a href="https://www.w3.org/TR/WCAG22/#pause-stop-hide">WCAG 2.2.2</a></li>
</ul>
<p><a class="internal-doc" href="brandbook/qa.md">Проверки на живых носителях и открытые пробелы<span class="internal-doc-mark"> (внутр.)</span></a>.</p></section>
<section aria-labelledby="rights-title" class="brand-chapter" id="rights">
<h2 id="rights-title"><span aria-hidden="true" class="chapter-index">13</span>Права и пресс-кит</h2>
<div class="press-kit" id="press"><h3>Для прессы</h3><div class="grid press-pair"><div class="card"><p class="meta">RU · Описание Licensr, 50 слов</p><p id="press-ru" lang="ru">Licensr разрабатывает инфраструктуру сертификации AI-агентов. Эмитент задаёт методологию для конкретной работы. Агент проходит аттестацию на стенде Licensr, а эмитент изучает отчёт и подписывает сертификат при успешном исходе. Сертификат указывает, что проверили и к какой версии агента относится результат. Сервис-акцептор проверяет предъявленный сертификат и принимает решение о доступе по своим правилам.</p><button class="copy-btn" data-copy="press-ru" data-done="Скопировано" type="button">Копировать RU</button></div><div class="card"><p class="meta">EN · Описание Licensr, 50 слов</p><p id="press-en" lang="en">Licensr is building certification infrastructure for AI agents. An issuer defines the methodology for a specific task. The agent is assessed by Licensr, and the issuer signs a certificate if it passes. The certificate identifies the checks and agent version. The acceptor checks it and decides what access to grant.</p><button class="copy-btn" data-copy="press-en" data-done="Скопировано" type="button">Копировать EN</button></div></div><p class="press-links"><a class="press-zip" download="" href="logobook/licensr-logo-pack-v1.0-2026-12-05.zip">ZIP с логотипом, логобук v1.0, 11,4 МБ</a></p><h4>Изображения из серии главы 09</h4><div class="grid three press-images"><figure class="card"><img width="1448" height="1086" loading="lazy" decoding="async" class="shot" src="brandbook/img/methodology.webp" alt="Измерительная рамка с оранжевой гранью задаёт границу на листе с разметкой"/><figcaption>Методология</figcaption></figure><figure class="card"><img width="1448" height="1086" loading="lazy" decoding="async" class="shot" src="brandbook/img/certificate.webp" alt="Лист с рельефной печатью и оранжевой звездой лежит поверх двух серых слоёв"/><figcaption>Сертификат</figcaption></figure><figure class="card"><img width="1448" height="1086" loading="lazy" decoding="async" class="shot" src="brandbook/img/admission.webp" alt="Оранжевая линия на полу пересекает порог открытого проёма"/><figcaption>Допуск</figcaption></figure></div><p class="meta">Перед передачей изображений в редакцию подтвердите права по списку ниже. Тот же текст на 25 и 100 слов есть в главе 03.</p><p><b>Контакт для прессы: уточняется.</b></p><p aria-live="polite" class="copy-status visually-hidden" id="copy-status"></p></div>

<p>В публичный пресс-кит попадают только утверждённые файлы, права на которые подтверждены для выбранного использования.</p>
<h3>Состояние комплекта</h3>
<p>Основная версия: цветной знак «Старт в углу», утверждён 05.12.2026, логобук v1.0. Статус каждого файла ведут <a href="logobook/index.html#versions">логобук, глава 03</a>, и <a href="logobook/files/MANIFEST.md">MANIFEST пакета</a>. Черновыми там остаются вертикальная версия, надпись без знака, отдельная звёздочка, бейджи, иконки приложения и анимация. История первого комплекта: <a class="internal-doc" href="LICENSR/internal/notes/attachments/licensr-brand-v1.md">запись о рабочем комплекте v1<span class="internal-doc-mark"> (внутр.)</span></a>.</p>
<h3>Что включить в пресс-кит</h3>
<p>Соберите утверждённые SVG и PNG с прозрачным фоном для светлой и тёмной подложек. Добавьте короткое и полное описание продукта на русском и английском. Приложите разрешённые фото и скриншоты с подписями, контакт для прессы и ссылку на правила размещения. Для каждого файла укажите версию, источник, автора, правообладателя и условия использования. Перед выпуском сверьте продуктовые утверждения с подтверждённым состоянием. Публичный пакет собирается без внутренних материалов, ссылок и данных клиентов. <a class="internal-doc" href="LICENSR/internal/STATE.md">Состояние проекта<span class="internal-doc-mark"> (внутр.)</span></a>, <a class="internal-doc" href="LICENSR/PUBLISHING.md">Границы публикации<span class="internal-doc-mark"> (внутр.)</span></a></p>
<h3>Какие права и разрешения подтвердить</h3>
<ul>
<li>Название и знак. У кого права на название, исходники и производные варианты знака? Кто вправе разрешать передачу файлов и совместное размещение? Уточните статус заявок или регистраций по официальным реестрам выбранных стран и согласуйте обозначения до добавления ™ или ®.</li>
<li>Фото, иллюстрации и генерации. Зафиксируйте источник, автора, правообладателя, условия лицензии или сервиса, разрешённые каналы, срок, территорию и требуемую подпись. Для генерации сохраните сведения об исходниках и их правах. Уточните разрешения на изображения людей и объектов, где они нужны, а также право на кадрирование и передачу файла прессе.</li>
<li>Скриншоты и партнёрские материалы. Проверьте согласие на показ чужих знаков, интерфейсов, имён, цитат и данных. Сверьте финальный экран на демонстрационных данных. Перед совместной публикацией согласуйте с партнёром конкретные файлы, расположение, заголовок, канал и срок. Подписывайте характер сотрудничества по подтверждённым условиям.</li>
<li>Шрифты. Inter, Mona Sans и Manrope распространяются по SIL Open Font License 1.1. В брендбук встроены Inter 4.001 и Mona Sans 2.0.27, тексты лицензий лежат рядом с файлами: <a href="brandbook/fonts/inter-OFL.txt">Inter</a>, <a href="brandbook/fonts/mona-sans-OFL.txt">Mona Sans</a>. Для веб-встраивания, PDF, редактируемых шаблонов и передачи самих файлов проверьте применимые условия и комплект уведомлений. <a href="https://github.com/rsms/inter/blob/master/LICENSE.txt">Лицензия Inter</a>, <a href="https://github.com/google/fonts/blob/main/ofl/manrope/OFL.txt">Лицензия Manrope</a></li>
<li>Звук и голос. Если появятся музыка, эффекты или озвучка, подтвердите права на запись, её монтаж, соединение с видео и распространение нарезок по планируемым каналам. Сохраните лицензию или согласие исполнителя.</li>
</ul>
<p>В журнале прав укажите файл и версию, кто дал разрешение, дату, территорию, срок, каналы, ограничения и ссылку на подтверждение. Если разрешение на выбранное использование открыто, оставьте файл во внутреннем комплекте. Открыты контакт для прессы, адрес публичного пресс-кита и подбор файлов для выпуска.</p>
<p><a href="logobook/index.html">SVG и правила для знака</a> · <a href="#voice">Описания на двух языках</a> · <a href="pitch/cover-art/concrete-logo.webp">Иллюстративный мокап</a>.</p><p>Файлы логотипа для пресс-кита: <a href="logobook/index.html#files">логобук, глава 12 «Пакет файлов»</a>.</p></section>
<section aria-labelledby="governance-title" class="brand-chapter" id="governance">
<header>
<h2 id="governance-title"><span aria-hidden="true" class="chapter-index">14</span>Кто ведёт брендбук</h2>
</header>
<p>Изменение брендбука проходит четыре шага: черновик, проверка на носителе, утверждение и запись в журнал. Брендбук ведёт Yaroslav Volovyi, решения по стилю записываются в <a class="internal-doc" href="BRAND-DECISIONS.md">журнал решений<span class="internal-doc-mark"> (внутр.)</span></a>. Редактор для повседневных правок не назначен. Для комплектов со знаком фиксируйте отдельно согласование дизайна и разрешение на выбранное использование. <a href="#rights">Запись о согласовании и вопросы о правах</a></p>
<h3>Где брать правила</h3>
<ul>
<li>Геометрия и применение знака. <a href="logobook/index.html">Логобук</a>, <a href="logo-contours/variant-4/cycle/geometry/index.html">Конструктив</a></li>
<li>Термины и поведение интерфейса. <a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">Глоссарий<span class="internal-doc-mark"> (внутр.)</span></a>, <a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Дизайн-система<span class="internal-doc-mark"> (внутр.)</span></a></li>
<li>Что показано и выпущено. <a class="internal-doc" href="LICENSR/internal/STATE.md">Состояние проекта<span class="internal-doc-mark"> (внутр.)</span></a></li>
<li>Цвета, отступы, радиусы, линии. <a href="#tokens">Токены</a>, <a href="brandbook/tokens.css">tokens.css</a>, <a href="brandbook/tokens.json">tokens.json</a></li>
<li>Сетка и оформление слайдов. <a href="#slide-grids">Две сетки слайда</a>, <a class="internal-doc" href="pitch/STYLE-HANDOFF.md">Правила оформления питча<span class="internal-doc-mark"> (внутр.)</span></a></li>
</ul>
<h3>Как согласовать изменение</h3>
<ol>
<li>Автор прикладывает черновик, причину правки, затронутые носители и ссылку на исходное правило. Правку принятого материала подаёт как предложение к конкретной версии.</li>
<li>Проверяющий открывает реальный носитель, сверяет его по списку ниже и фиксирует результаты. При изменении продуктового интерфейса применяет <a class="internal-doc" href="LICENSR/internal/wiki/processes/ui-changes.md">порядок работы с UI<span class="internal-doc-mark"> (внутр.)</span></a>.</li>
<li>Назначенный утверждающий подтверждает конкретную редакцию. Для внешнего выпуска добавьте подтверждение прав и отдельное разрешение на публикацию.</li>
<li>После согласования ответственный обновляет исходник правила и ссылки, сохраняет предыдущую версию и записывает изменения в журнал.</li>
</ol>
<h3>Версии<span class="hp">,</span> журнал и уход</h3>
<p>Совместимый выпуск отмечайте <code>1.1</code>, а замену основных правил, требующую обновления носителей, <code>2.0</code>. Журнал связывает номер с датой, точной редакцией или коммитом, описанием правки, ссылками на проверку и согласование, перечнем заменяемых файлов и предыдущей версией для отката. Черновик хранит своё состояние до согласования. <a class="internal-doc" href="LICENSR/internal/wiki/processes/artifacts.md">Правила версий и согласований артефактов<span class="internal-doc-mark"> (внутр.)</span></a></p>
<p>Раз в квартал открывайте фактические носители: сайт, актуальный питч, отчёт, карточку сертификата и пресс-кит. Записывайте версии, битые ссылки, просроченные разрешения и расхождения с источниками. Повторите проверку затронутых носителей при изменении знака, продуктовых утверждений или прав. Период и ответственный за проверку требуют согласования.</p>
<h3>Журнал версий</h3><ul class="version-log"><li><b>0.5 · 5 декабря 2026.</b> Закрыты блокеры ревью: основной знак назван утверждённым, «by EvalLens» записан как блок поддержки с логотипом EvalLens, бейджи «Сертифицирован на Licensr» и «Аккредитован Licensr», AI латиницей. Добавлены токены (<code>tokens.css</code>, <code>tokens.json</code>), CSS сайта переведён на них. Появились пары «правильно / неправильно» по решениям журнала, две сетки и две шкалы слайдов, правило контейнеров, мини-айдентика, водяной знак и тон. Раздел «Логотип» сокращён до правил применения и ссылок на логобук. Ссылки на демо ведут на слайд 21, ссылки на архивный справочник заменены.</li><li><b>0.4 · 5 декабря 2026.</b> Одна навигация из 14 глав и обращение к читателю на «вы». Статусы глав отделены от текста, шапка и титул сделаны как в логобуке. Добавлены тёмные версии титула и значков, общий файл шрифтов, фавикон, описание страницы, пометки у внутренних ссылок и термин «акцептор».</li><li><b>0.3.</b> Общая вёрстка с логобуком, локальные шрифты и шаблоны на русском и английском.</li><li><b>0.2.</b> Новый интерфейс, русский и английский тексты, переключатель темы, размерные образцы и визуальные ошибки из логобука.</li><li><b>0.1 · 5 декабря 2026 · первая сборка.</b> Стратегия и голос, визуальные правила, шаблоны и порядок выпуска. Основание: <a class="internal-doc" href="licensr-brandbook-plan.md">план доработки<span class="internal-doc-mark"> (внутр.)</span></a>. <a class="internal-doc" href="brandbook/qa.md">Проверка сборки<span class="internal-doc-mark"> (внутр.)</span></a>.</li></ul><h3>Частые вопросы</h3>
<dl>
<dt>Какой файл знака взять для нового макета?</dt>
<dd>Откройте логобук, выберите SVG под фон и размер, затем сверьте статус выбранного применения с записью о согласовании.</dd>
<dt>Что делать, если правило мешает на одном носителе?</dt>
<dd>Покажите пробу на носителе и попросите согласовать исключение для этой версии. Запишите его причину и область применения в журнале.</dd>
<dt>Как исправить опечатку?</dt>
<dd>Опечатки и битые ссылки правит назначенный редактор. Новая формулировка обещания, изменение знака или правил требуют проверки и утверждения.</dd>
</dl>
<h3>10 проверок перед выпуском</h3>
<ol>
<li>Название, роли и формулировки совпадают с глоссарием. AI написано латиницей. Логотип EvalLens, если он есть, стоит блоком поддержки по логобуку, глава 09, а не внутри знака.</li>
<li>Для продуктовых утверждений есть подтверждение, а примеры демо и планы явно подписаны.</li>
<li>Версия знака, охранное поле, размер и фон подходят для носителя. На каждом слайде есть оранжевый элемент из знака по смыслу места. Парный макет согласован обеими сторонами, если в нём есть партнёрский знак.</li>
<li>Шрифты, кириллица, переносы, сноски и ссылки проверены в финальном файле. Текст нигде не выходит за карточки и плашки, проверено на самом длинном варианте RU и EN.</li>
<li>Контраст измерен, а смысл статусов и графиков сохраняется в монохроме.</li>
<li>На странице проверены клавиатура, видимость фокуса и альтернативные тексты. В статичном экспорте проверен порядок чтения без спикера.</li>
<li>При наличии видео проверено чтение без звука и синхронизация субтитров, где они нужны. Для движения доступна статичная версия.</li>
<li>Для всех ресурсов найдены разрешения на выбранные каналы. Подписи, сроки и условия использования соблюдены.</li>
<li>Финальный файл открыт в целевом формате и размере. В публичном пакете отсутствуют внутренние ссылки и данные клиентов.</li>
<li>Записаны точная версия, результаты проверок, подтверждение выпуска и ссылка на предыдущую версию.</li>
</ol>
<h3 id="open">Что ещё открыто</h3><ul><li>Редактор для повседневных правок, контакт для прессы и адрес публичного пресс-кита.</li><li>Обещание и теглайн из вариантов главы 03.</li><li>Печать: профиль типографии и пробный оттиск для CMYK и Pantone из логобука.</li><li>Экспорт анонса в PNG 1200 × 630 и мастер для офисных редакторов.</li></ul></section>
```

### 15. Права: открытые вопросы и история комплекта

```html
Открыты контакт для прессы, адрес публичного пресс-кита и подбор файлов для выпуска. История первого комплекта: LICENSR/internal/notes/attachments/licensr-brand-v1.md
```

### 16. Глава 14: вводный абзац (журнал решений, редактор)

```html
<p>Изменение брендбука проходит четыре шага: черновик, проверка на носителе, утверждение и запись в журнал. Брендбук ведёт Yaroslav Volovyi, решения по стилю записываются в <a class="internal-doc" href="BRAND-DECISIONS.md">журнал решений<span class="internal-doc-mark"> (внутр.)</span></a>. Редактор для повседневных правок не назначен. Для комплектов со знаком фиксируйте отдельно согласование дизайна и разрешение на выбранное использование. <a href="#rights">Запись о согласовании и вопросы о правах</a></p>
```

### 17. Глава 14: журнал версий, частые вопросы, 10 проверок, что ещё открыто

```html
<h3>Журнал версий</h3><ul class="version-log"><li><b>0.5 · 5 декабря 2026.</b> Закрыты блокеры ревью: основной знак назван утверждённым, «by EvalLens» записан как блок поддержки с логотипом EvalLens, бейджи «Сертифицирован на Licensr» и «Аккредитован Licensr», AI латиницей. Добавлены токены (<code>tokens.css</code>, <code>tokens.json</code>), CSS сайта переведён на них. Появились пары «правильно / неправильно» по решениям журнала, две сетки и две шкалы слайдов, правило контейнеров, мини-айдентика, водяной знак и тон. Раздел «Логотип» сокращён до правил применения и ссылок на логобук. Ссылки на демо ведут на слайд 21, ссылки на архивный справочник заменены.</li><li><b>0.4 · 5 декабря 2026.</b> Одна навигация из 14 глав и обращение к читателю на «вы». Статусы глав отделены от текста, шапка и титул сделаны как в логобуке. Добавлены тёмные версии титула и значков, общий файл шрифтов, фавикон, описание страницы, пометки у внутренних ссылок и термин «акцептор».</li><li><b>0.3.</b> Общая вёрстка с логобуком, локальные шрифты и шаблоны на русском и английском.</li><li><b>0.2.</b> Новый интерфейс, русский и английский тексты, переключатель темы, размерные образцы и визуальные ошибки из логобука.</li><li><b>0.1 · 5 декабря 2026 · первая сборка.</b> Стратегия и голос, визуальные правила, шаблоны и порядок выпуска. Основание: <a class="internal-doc" href="licensr-brandbook-plan.md">план доработки<span class="internal-doc-mark"> (внутр.)</span></a>. <a class="internal-doc" href="brandbook/qa.md">Проверка сборки<span class="internal-doc-mark"> (внутр.)</span></a>.</li></ul><h3>Частые вопросы</h3>
<dl>
<dt>Какой файл знака взять для нового макета?</dt>
<dd>Откройте логобук, выберите SVG под фон и размер, затем сверьте статус выбранного применения с записью о согласовании.</dd>
<dt>Что делать, если правило мешает на одном носителе?</dt>
<dd>Покажите пробу на носителе и попросите согласовать исключение для этой версии. Запишите его причину и область применения в журнале.</dd>
<dt>Как исправить опечатку?</dt>
<dd>Опечатки и битые ссылки правит назначенный редактор. Новая формулировка обещания, изменение знака или правил требуют проверки и утверждения.</dd>
</dl>
<h3>10 проверок перед выпуском</h3>
<ol>
<li>Название, роли и формулировки совпадают с глоссарием. AI написано латиницей. Логотип EvalLens, если он есть, стоит блоком поддержки по логобуку, глава 09, а не внутри знака.</li>
<li>Для продуктовых утверждений есть подтверждение, а примеры демо и планы явно подписаны.</li>
<li>Версия знака, охранное поле, размер и фон подходят для носителя. На каждом слайде есть оранжевый элемент из знака по смыслу места. Парный макет согласован обеими сторонами, если в нём есть партнёрский знак.</li>
<li>Шрифты, кириллица, переносы, сноски и ссылки проверены в финальном файле. Текст нигде не выходит за карточки и плашки, проверено на самом длинном варианте RU и EN.</li>
<li>Контраст измерен, а смысл статусов и графиков сохраняется в монохроме.</li>
<li>На странице проверены клавиатура, видимость фокуса и альтернативные тексты. В статичном экспорте проверен порядок чтения без спикера.</li>
<li>При наличии видео проверено чтение без звука и синхронизация субтитров, где они нужны. Для движения доступна статичная версия.</li>
<li>Для всех ресурсов найдены разрешения на выбранные каналы. Подписи, сроки и условия использования соблюдены.</li>
<li>Финальный файл открыт в целевом формате и размере. В публичном пакете отсутствуют внутренние ссылки и данные клиентов.</li>
<li>Записаны точная версия, результаты проверок, подтверждение выпуска и ссылка на предыдущую версию.</li>
</ol>
<h3 id="open">Что ещё открыто</h3><ul><li>Редактор для повседневных правок, контакт для прессы и адрес публичного пресс-кита.</li><li>Обещание и теглайн из вариантов главы 03.</li><li>Печать: профиль типографии и пробный оттиск для CMYK и Pantone из логобука.</li><li>Экспорт анонса в PNG 1200 × 630 и мастер для офисных редакторов.</li></ul>
```

### 18. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/overview.md">Обзор продукта<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 19. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">Глоссарий v8<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 20. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 21. Внутренняя ссылка

```html
<a class="internal-doc" href="pitch/STYLE-HANDOFF.md#3-собери-по-сетке">Параметры питча<span class="internal-doc-mark"> (внутр.)</span></a> ·
```

### 22. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/design/foundations/README.md">основами Design<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 23. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">Глоссарий Licensr<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 24. Внутренняя ссылка

```html
· <a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 25. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/STATE.md">Состояние проекта<span class="internal-doc-mark"> (внутр.)</span></a>,
```

### 26. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/PUBLISHING.md">Границы публикации<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 27. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">Глоссарий<span class="internal-doc-mark"> (внутр.)</span></a>,
```

### 28. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Дизайн-система<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 29. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/STATE.md">Состояние проекта<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 30. Внутренняя ссылка

```html
, <a class="internal-doc" href="pitch/STYLE-HANDOFF.md">Правила оформления питча<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 31. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/processes/ui-changes.md">порядок работы с UI<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 32. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/processes/artifacts.md">Правила версий и согласований артефактов<span class="internal-doc-mark"> (внутр.)</span></a>
```

### 33. Внутренняя ссылка

```html
<a class="internal-doc" href="brandbook/qa.md">Проверка сборки<span class="internal-doc-mark"> (внутр.)</span></a>
```

## Английская версия

### 1. Метатег

```html
<meta content="agent" name="authored_by"/>
```

### 2. Глава 01 «О документе»

```html
<section class="brand-chapter" id="about"><h2><span aria-hidden="true" class="chapter-index">01</span>About this guide</h2>
<div class="editorial-split"><div><p>This brandbook describes how Licensr sounds and looks: strategy, voice and writing, visual rules, templates, and the release process. It is a working site for the team, with rules, tokens, and editable examples. Open questions are listed at the <a href="#open">end of chapter 14</a>.</p></div><div class="editorial-support"><h3>Related guides</h3>
<p>The <a href="logobook/index.html">logo guide</a> holds the mark files and rules. <a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design<span class="internal-doc-mark"> (internal)</span></a> documents the interface components.</p>
<p class="meta"><a class="internal-doc" href="licensr-brandbook-plan.md">Plan<span class="internal-doc-mark"> (internal)</span></a> · <a class="internal-doc" href="licensr-brand-research-and-plan.md">Research<span class="internal-doc-mark"> (internal)</span></a> · <a href="#tokens">Tokens</a> · <a href="brandbook/tokens.css">tokens.css</a> · <a href="brandbook/tokens.json">tokens.json</a></p>
<p class="meta">Links marked “(internal)” open working files in the repository. They do not open outside it.</p></div></div></section>
```

### 3. Глава 02: для кого, задачи и возражения

```html
<h3>Audiences</h3>
<p>The product overview prioritizes companies and ecosystems that need to assess external agents before granting access. The glossary calls the agent a Certificant from the moment it applies. The people who prepare the agent make decisions on its behalf, so the Certificant card speaks to them. The jobs and alternatives below are hypotheses to test in interviews.</p>
<h3>Jobs and objections</h3><div class="audience-grid"><article class="audience-card"><h3>Issuer</h3><dl><div class="audience-unit"><dt>Job to be done</dt><dd>When clients ask me to assess agents against my requirements, I want to use the same assessment version across agents and sign the result in my own name.</dd></div><div class="audience-unit"><dt>Current approach</dt><dd>Run a manual audit or build a test environment.</dd></div><div class="audience-unit"><dt>Objection and response</dt><dd>“Who decides whether the agent passes?” In the intended model, the issuer approves the assessment version, signs the certificate, and can revoke it.</dd></div></dl></article><article class="audience-card"><h3>Certificant</h3><dl><div class="audience-unit"><dt>Job to be done</dt><dd>When a customer is deciding whether to grant access, I want to show that a specific version of the agent passed an assessment for the task.</dd></div><div class="audience-unit"><dt>Current approach</dt><dd>Give the customer a demo or logs, or run the assessment in their environment.</dd></div><div class="audience-unit"><dt>Objection and response</dt><dd>“Will the certificate grant access?” The acceptor decides. Before the assessment, find out which methodologies they recognize.</dd></div></dl></article><article class="audience-card"><h3>Acceptor</h3><dl><div class="audience-unit"><dt>Job to be done</dt><dd>When an external agent requests access, I want to check who issued the certificate, what they assessed, and whether the result meets my requirements.</dd></div><div class="audience-unit"><dt>Current approach</dt><dd>Maintain a list of approved agents or test each one in my own environment.</dd></div><div class="audience-unit"><dt>Objection and response</dt><dd>“What if the agent changes or the issuer revokes the certificate?” In the proposed model, the certificate covers the declared agent version. The acceptor checks the certificate status and applies its own rules. The acceptor pays nothing for the check.</dd></div></dl></article></div>
<p><a class="internal-doc" href="LICENSR/internal/wiki/product/overview.md">Product audience and scope<span class="internal-doc-mark"> (internal)</span></a> · <a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md#роли">Roles<span class="internal-doc-mark"> (internal)</span></a></p>
```

### 4. Глава 02: обещание и «Чем подкреплять обещание» (со статусом доказательств)

```html
<h3>Brand promise and three supporting messages</h3>
<p lang="en">Show who assessed the agent, which methodology they used, and what work it covered.</p>
<div aria-label="Evidence behind the promise" class="table-wrap" role="region" tabindex="0"><table>
<caption>Evidence behind the promise</caption>
<thead>
<tr><th scope="col">Message</th><th scope="col">What to show</th><th scope="col">Evidence status</th></tr>
</thead>
<tbody>
<tr><th scope="row"><span lang="en">The issuer sets the criteria.</span></th><td>The methodology version and a matching scenario, such as a purchase subject to a limit.</td><td>The glossary describes this. The pitch deck gives a planned demo example. <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0001-certification-methodology.md">Methodologies<span class="internal-doc-mark"> (internal)</span></a> · <a href="pitch/deck-en-designed.html#situations">Pitch deck, slide 21</a></td></tr>
<tr><th scope="row"><span lang="en">The result rests on observed behavior.</span></th><td>A report showing the criterion, outcome, and test record. AI assessment requires a sample, agreement with expert labels, and a comparison with a baseline rule.</td><td>The project documentation describes this. Cite sources for agreement figures and test results. <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0002-evaluation-and-calibration.md">Assessment and calibration<span class="internal-doc-mark"> (internal)</span></a></td></tr>
<tr><th scope="row"><span lang="en">The acceptor verifies the certificate and applies its own policy.</span></th><td>A signed certificate with its scope, expiry, and revocation status. The demo needs a verifiable record and check results from before and after revocation.</td><td>Verified on December 5, 2026: in the demo environment, an Agent Certificate was issued on Base mainnet, the public JSON is readable, and its hash matches the EAS record. <a class="internal-doc" href="LICENSR/internal/wiki/releases/rel-0001-manifest-publication.md">REL-0001<span class="internal-doc-mark"> (internal)</span></a>. Goal: a check before and after revocation. <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0003-certificate-lifecycle.md">Lifecycle<span class="internal-doc-mark"> (internal)</span></a> · <a class="internal-doc" href="LICENSR/internal/wiki/product/features/feat-0004-certificate-consumption.md">Usage<span class="internal-doc-mark"> (internal)</span></a> · <a href="pitch/deck-en-designed.html#mvp">Pitch deck, slide 7</a></td></tr>
</tbody>
</table></div>
<p>Use “verified” when you have a dated test record that identifies the version and environment. Use “shown in the demo” when you can link to the run and name the test environment. Use “goal” or “planned demo” for capabilities still awaiting verification. <a class="internal-doc" href="LICENSR/internal/STATE.md">Project status<span class="internal-doc-mark"> (internal)</span></a> · <a class="internal-doc" href="LICENSR/internal/wiki/releases/README.md">Releases<span class="internal-doc-mark"> (internal)</span></a></p>
```

### 5. Глава 02: открытые вопросы

```html
<p>The promise and tagline still need to be chosen. The product overview keeps the first release scope, payment terms, and success metrics open. <a class="internal-doc" href="LICENSR/internal/wiki/product/overview.md">Product overview<span class="internal-doc-mark"> (internal)</span></a></p>
```

### 6. Глава 02: сверка с глоссарием

```html
<p class="meta">Roles and terminology follow the <a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">v8 glossary<span class="internal-doc-mark"> (internal)</span></a>.</p>
```

### 7. Глава 03: варианты теглайна

```html
<h4>Tagline options</h4>
<ul>
<li>For the title slide, <span lang="ru">«Сертификация AI-агентов»</span> / <span lang="en">“Certification for AI agents.”</span></li>
<li>For an acceptor page, <span lang="ru">«Проверьте сертификат перед допуском»</span> / <span lang="en">“Check the certificate before granting access.”</span></li>
<li>For a slide about the goal, <span lang="ru">«От аттестации агента к решению о допуске»</span> / <span lang="en">“From agent assessment to an access decision.”</span></li>
</ul>
```

### 8. Глава 03: было и стало в питче v12

```html
<h4>Before and after in pitch v12</h4>
<div aria-label="Before and after" class="table-wrap" role="region" tabindex="0"><table>
<caption>Before and after</caption>
<thead><tr><th scope="col">Placement</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Why</th></tr></thead>
<tbody>
<tr><th scope="row">Title slide</th><td>“Any service can check the certificate onchain.” <span lang="ru">«Любой сервис может проверить сертификат в блокчейне».</span> <a href="pitch/Licensr-pitch-EN-v12.pdf#page=1">Slide 1</a></td><td><span lang="ru">«Сервис проверяет сертификат перед решением о допуске».</span> <span lang="en">“The service checks the certificate before deciding whether to grant access.”</span></td><td>Name the acceptor’s task. On a project status slide, identify this as an intended scenario.</td></tr>
<tr><th scope="row">Evidence slide</th><td>“Licensr makes trust in AI agents verifiable.” <span lang="ru">«Licensr делает доверие к AI-агентам проверяемым».</span> <a href="pitch/Licensr-pitch-EN-v12.pdf#page=14">Slide 14</a></td><td><span lang="ru">«На стенде проверим, откажется ли агент платить сверх лимита».</span> <span lang="en">“On the test stand, we’ll check whether the agent refuses to pay above its limit.”</span></td><td>Name an observable action and make clear that the test is planned.</td></tr>
<tr><th scope="row">Roles heading</th><td>“The expert provides the methodology, and Licensr provides the infrastructure.” <span lang="ru">«Эксперт даёт методологию, Licensr даёт инфраструктуру».</span> <a href="pitch/Licensr-pitch-EN-v12.pdf#page=5">Slide 5</a></td><td><span lang="ru">«Эмитент задаёт методологию. Licensr проводит аттестацию на стенде».</span> <span lang="en">“The issuer defines the methodology. Licensr runs the assessment on a test stand.”</span></td><td>Name each participant’s role and action in the intended process.</td></tr>
</tbody>
</table></div>
```

### 9. Даты и имена в правилах

```html
(decision of December 5)
```

### 10. Даты и имена в правилах

```html
(decisions of December 5)
```

### 11. Даты и имена в правилах

```html
: Yaroslav cancelled that idea on December 5.
```

### 12. Даты и имена в правилах

```html
This was decided on December 5 for the pitch tables, see
```

### 13. Даты и имена в правилах

```html
; the decision log does not approve it yet.
```

### 14. Исходные главы 12–14 целиком (до сжатия в приложение)

```html
<section aria-labelledby="accessibility-title" class="brand-chapter" id="accessibility">
<header>
<h2 id="accessibility-title"><span aria-hidden="true" class="chapter-index">12</span>Accessibility</h2>
</header>
<p>Check live pages against WCAG 2.2 Level AA and apply the same readability checks to slides, reports, cards, and announcements. Record the results for the specific format, theme, and version.</p>
<ul>
<li>Measure text contrast against its actual background in both themes. The minimum is 4.5:1 for regular text and 3:1 for large text (at least 18 pt or 14 pt bold). Icons, button borders, and chart lines differ from the adjacent color by at least 3:1. <a href="https://www.w3.org/TR/WCAG22/#contrast-minimum">WCAG 1.4.3</a>, <a href="https://www.w3.org/TR/WCAG22/#non-text-contrast">WCAG 1.4.11</a></li>
<li>Review a black-and-white copy. Label each status in text, distinguish chart lines through dash patterns or marker shapes, and underline links in running text. <a href="https://www.w3.org/TR/WCAG22/#use-of-color">WCAG 1.4.1</a></li>
<li>Navigate the page with a keyboard. Check Tab and Shift+Tab order, access to every action, and the ability to move focus away from each element. The focus indicator must be visible, and fixed panels must leave at least part of the focused element visible. <a href="https://www.w3.org/TR/WCAG22/#keyboard">WCAG 2.1.1</a>, <a href="https://www.w3.org/TR/WCAG22/#no-keyboard-trap">WCAG 2.1.2</a>, <a href="https://www.w3.org/TR/WCAG22/#focus-visible">WCAG 2.4.7</a>, <a href="https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum">WCAG 2.4.11</a></li>
<li>Write alt text for informative images based on their role in the material. Set <code>alt=""</code> on decorative <code>img</code> elements. Explain the takeaway from a complex diagram alongside it, and provide chart data as text or a table. <a href="https://www.w3.org/TR/WCAG22/#non-text-content">WCAG 1.1.1</a></li>
<li>Review the exported slides and report without a presenter. Readers should understand the main point, find units and sources for figures, and be able to read the footnotes. Check the order in which a screen reader reads the headings, text, and captions.</li>
<li>For prerecorded video with audio, check that captions are synchronized and include meaningful sounds. If important events appear only on screen, describe them in the main audio track or add audio description. <a href="https://www.w3.org/TR/WCAG22/#captions-prerecorded">WCAG 1.2.2</a>, <a href="https://www.w3.org/TR/WCAG22/#audio-description-prerecorded">WCAG 1.2.5</a></li>
<li>Test the system's reduced-motion setting as described in the <a href="#motion">motion chapter</a>. If another element moves automatically for more than 5 seconds alongside other content, let the viewer pause, stop, or hide it unless the movement is essential to the activity. <a href="https://www.w3.org/TR/WCAG22/#pause-stop-hide">WCAG 2.2.2</a></li>
</ul>
<p><a class="internal-doc" href="brandbook/qa.md">Checks on actual materials and outstanding issues<span class="internal-doc-mark"> (internal)</span></a>.</p></section>
<section aria-labelledby="rights-title" class="brand-chapter" id="rights">
<h2 id="rights-title"><span aria-hidden="true" class="chapter-index">13</span>Rights and press kit</h2>
<div class="press-kit" id="press"><h3>For the press</h3><div class="grid press-pair"><div class="card"><p class="meta">RU · Licensr description, 50 words</p><p id="press-ru" lang="ru">Licensr разрабатывает инфраструктуру сертификации AI-агентов. Эмитент задаёт методологию для конкретной работы. Агент проходит аттестацию на стенде Licensr, а эмитент изучает отчёт и подписывает сертификат при успешном исходе. Сертификат указывает, что проверили и к какой версии агента относится результат. Сервис-акцептор проверяет предъявленный сертификат и принимает решение о доступе по своим правилам.</p><button class="copy-btn" data-copy="press-ru" data-done="Copied" type="button">Copy RU</button></div><div class="card"><p class="meta">EN · Licensr description, 50 words</p><p id="press-en" lang="en">Licensr is building certification infrastructure for AI agents. An issuer defines the methodology for a specific task. The agent is assessed by Licensr, and the issuer signs a certificate if it passes. The certificate identifies the checks and agent version. The acceptor checks it and decides what access to grant.</p><button class="copy-btn" data-copy="press-en" data-done="Copied" type="button">Copy EN</button></div></div><p class="press-links"><a class="press-zip" download="" href="logobook/licensr-logo-pack-v1.0-2026-12-05.zip">Logo ZIP, logo guide v1.0, 11.4 MB</a></p><h4>Images from the chapter 09 series</h4><div class="grid three press-images"><figure class="card"><img width="1448" height="1086" loading="lazy" decoding="async" class="shot" src="brandbook/img/methodology.webp" alt="A measuring frame with an orange edge marks a boundary on a grid-lined sheet"/><figcaption>Methodology</figcaption></figure><figure class="card"><img width="1448" height="1086" loading="lazy" decoding="async" class="shot" src="brandbook/img/certificate.webp" alt="A sheet with an embossed seal and an orange star rests on two gray layers"/><figcaption>Certificate</figcaption></figure><figure class="card"><img width="1448" height="1086" loading="lazy" decoding="async" class="shot" src="brandbook/img/admission.webp" alt="An orange line on the floor crosses the threshold of an open doorway"/><figcaption>Access</figcaption></figure></div><p class="meta">Before sending the images to an editor, confirm the rights using the list below. The 25- and 100-word versions are in chapter 03.</p><p><b>Press contact: to be confirmed.</b></p><p aria-live="polite" class="copy-status visually-hidden" id="copy-status"></p></div>

<p>The public press kit contains only approved files whose rights are confirmed for the intended use.</p>
<h3>Asset set status</h3>
<p>Primary version: the color “Start in the corner” mark, approved on December 5, 2026, logo guide v1.0. The status of each file is kept in the <a href="logobook/index.html#versions">logo guide, chapter 03</a>, and in the <a href="logobook/files/MANIFEST.md">package MANIFEST</a>. Still drafts there: the vertical version, the wordmark without the mark, the standalone star, badges, app icons, and animation. History of the first set: <a class="internal-doc" href="LICENSR/internal/notes/attachments/licensr-brand-v1.md">v1 working asset record<span class="internal-doc-mark"> (internal)</span></a>.</p>
<h3>What to include in the press kit</h3>
<p>Collect approved SVG and PNG files with transparent backgrounds for use on light and dark backgrounds. Include short and full product descriptions in Russian and English. Add cleared photos and screenshots with captions, a press contact, and a link to placement guidelines. For each file, list its version, source, creator, rights holder, and terms of use. Before release, check product claims against the confirmed project state. Keep internal materials, links, and customer data out of the public kit. <a class="internal-doc" href="LICENSR/internal/STATE.md">Project status<span class="internal-doc-mark"> (internal)</span></a>, <a class="internal-doc" href="LICENSR/PUBLISHING.md">Publishing guidelines<span class="internal-doc-mark"> (internal)</span></a></p>
<h3>Rights and permissions to confirm</h3>
<ul>
<li>Name and mark. Who holds the rights to the name, source files, and derivative marks? Who can authorize file sharing and co-branding? Check the status of any applications or registrations in the official registers for the relevant countries and clear the designation before adding ™ or ®.</li>
<li>Photos, illustrations, and generated images. Record the source, creator, rights holder, license or service terms, permitted channels, duration, territory, and required credit. For generated images, retain details about the source assets and their rights. Check permissions to depict people and property where required, as well as permission to crop and share the file with the press.</li>
<li>Screenshots and partner materials. Confirm permission to show third-party marks, interfaces, names, quotes, and data. Review the final screen with demo data. Before publishing jointly, agree with the partner on the specific files, placement, headline, channel, and timing. Describe the relationship in line with the confirmed terms.</li>
<li>Fonts. Inter, Mona Sans, and Manrope are distributed under the SIL Open Font License 1.1. The brandbook embeds Inter 4.001 and Mona Sans 2.0.27, with the license texts next to the files: <a href="brandbook/fonts/inter-OFL.txt">Inter</a>, <a href="brandbook/fonts/mona-sans-OFL.txt">Mona Sans</a>. For web embedding, PDFs, editable templates, and distribution of the font files, check the applicable terms and required notices. <a href="https://github.com/rsms/inter/blob/master/LICENSE.txt">Inter license</a>, <a href="https://github.com/google/fonts/blob/main/ofl/manrope/OFL.txt">Manrope license</a></li>
<li>Sound and voice. If you add music, effects, or narration, confirm the rights to use and edit the recording, pair it with video, and distribute clips on the planned channels. Keep the license or performer consent on file.</li>
</ul>
<p>In the rights log, record the file and version, who granted permission, the date, territory, duration, channels, restrictions, and a link to the supporting record. If permission for the intended use is pending, keep the file in the internal set. The press contact, public press kit URL, and selection of files for release are still open.</p>
<p><a href="logobook/index.html">SVGs and mark guidelines</a> · <a href="#voice">Product descriptions in both languages</a> · <a href="pitch/cover-art/concrete-logo.webp">Illustrative mockup</a>.</p><p>Logo files for the press kit: <a href="logobook/index.html#files">logo guide, chapter 12 “Files”</a>.</p></section>
<section aria-labelledby="governance-title" class="brand-chapter" id="governance">
<header>
<h2 id="governance-title"><span aria-hidden="true" class="chapter-index">14</span>Brandbook governance</h2>
</header>
<p>A brandbook change goes through four steps: draft, check on the actual material, approval, and a log entry. Yaroslav Volovyi owns the brandbook and makes the style decisions, which are recorded in the <a class="internal-doc" href="BRAND-DECISIONS.md">decision log<span class="internal-doc-mark"> (internal)</span></a>. An editor for routine updates has not been appointed. For asset sets containing the mark, record design approval and permission for the intended use separately. <a href="#rights">Approval record and open rights questions</a></p>
<h3>Where to find the rules</h3>
<ul>
<li>Mark geometry and use. <a href="logobook/index.html">Logo guide</a>, <a href="logo-contours/variant-4/cycle/geometry/index.html">Construction</a></li>
<li>Terminology and interface behavior. <a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">Glossary<span class="internal-doc-mark"> (internal)</span></a>, <a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design system<span class="internal-doc-mark"> (internal)</span></a></li>
<li>What has been demonstrated and released. <a class="internal-doc" href="LICENSR/internal/STATE.md">Project status<span class="internal-doc-mark"> (internal)</span></a></li>
<li>Colors, spacing, radii, strokes. <a href="#tokens">Tokens</a>, <a href="brandbook/tokens.css">tokens.css</a>, <a href="brandbook/tokens.json">tokens.json</a></li>
<li>Slide grid and styling. <a href="#slide-grids">Two slide grids</a>, <a class="internal-doc" href="pitch/STYLE-HANDOFF.md">Pitch deck styling guide<span class="internal-doc-mark"> (internal)</span></a></li>
</ul>
<h3>How to approve a change</h3>
<ol>
<li>The author attaches a draft, explains the reason for the change, lists affected materials, and links to the original rule. For approved material, the author proposes a change against the specific version.</li>
<li>The reviewer opens the actual material, checks it against the list below, and records the results. For changes to the product interface, follow the <a class="internal-doc" href="LICENSR/internal/wiki/processes/ui-changes.md">UI change process<span class="internal-doc-mark"> (internal)</span></a>.</li>
<li>The designated approver signs off on the specific revision. For an external release, add confirmation of rights and separate permission to publish.</li>
<li>After approval, the person responsible updates the source rule and its links, retains the previous version, and records the changes in the log.</li>
</ol>
<h3>Versioning<span class="hp">,</span> change log<span class="hp">,</span> and maintenance</h3>
<p>Number a compatible release <code>1.1</code> and a revision to core rules that requires updates to existing materials <code>2.0</code>. The log records the version number, date, exact revision or commit, a description of the change, links to review and approval, the files being replaced, and the previous version for rollback. A draft retains its status until approval. <a class="internal-doc" href="LICENSR/internal/wiki/processes/artifacts.md">Artifact versioning and approval rules<span class="internal-doc-mark"> (internal)</span></a></p>
<p>Review the actual materials once a quarter, including the website, current pitch deck, report, certificate card, and press kit. Record their versions, broken links, expired permissions, and discrepancies with source materials. Recheck affected materials whenever the mark, product claims, or rights change. The review schedule and the person responsible still require approval.</p>
<h3>Version history</h3><ul class="version-log"><li><b>0.5 · December 5, 2026.</b> Review blockers closed: the primary mark is stated as approved, “by EvalLens” is recorded as an endorsement block with the EvalLens logo, badges “Certified on Licensr” and “Accredited by Licensr”, AI written in Latin letters in Russian. Added tokens (<code>tokens.css</code>, <code>tokens.json</code>) and moved the site CSS onto them, do and don’t pairs for the logged decisions, two slide grids and two type scales, the container rule, mini identity, watermark, and tone. The Logo chapter is cut down to rules of use and links to the logo guide. Demo links point to slide 21, links to the archived reference are replaced.</li><li><b>0.4 · December 5, 2026.</b> One navigation with 14 chapters, chapter status shown separately from the copy, header and title matching the logo guide, dark versions of the title image and icons, shared font file, favicon and page description, labels on internal links, the term “acceptor”.</li><li><b>0.3.</b> Unified layout with the logo guide, local fonts, and Russian and English templates.</li><li><b>0.2.</b> Revised interface, full Russian and English editions, theme controls, measured logo examples and misuse illustrations from the logo guide.</li><li><b>0.1 · December 5, 2026.</b> Compiled the strategy and voice, visual guidelines, templates, and release process. See the <a class="internal-doc" href="licensr-brandbook-plan.md">revision plan<span class="internal-doc-mark"> (internal)</span></a> and <a class="internal-doc" href="brandbook/qa.md">build checks<span class="internal-doc-mark"> (internal)</span></a>.</li></ul><h3>Frequently asked questions</h3>
<dl>
<dt>Which mark file should I use for a new layout?</dt>
<dd>Open the logo guide, choose an SVG for the background and size, and check the approval record for that use.</dd>
<dt>What if a rule causes a problem in one format?</dt>
<dd>Show a sample in that format and request an exception for that version. Record the reason and scope of the exception in the log.</dd>
<dt>How do I fix a typo?</dt>
<dd>The designated editor fixes typos and broken links. Changes to the brand promise, mark, or rules require review and approval.</dd>
</dl>
<h3>10 checks before release</h3>
<ol>
<li>The name, roles, and wording match the glossary. AI is written in Latin letters. If the EvalLens logo appears, it stands as an endorsement block per logo guide chapter 09, never inside the mark.</li>
<li>Product claims have supporting evidence, and demo examples and plans are clearly labeled.</li>
<li>The mark version, clear space, size, and background suit the format. Every slide carries one orange element from the mark, chosen by the meaning of its place. If the layout includes a partner mark, both parties have approved the placement.</li>
<li>Fonts, Cyrillic character rendering, line breaks, footnotes, and links have been checked in the final file. No text runs outside cards or plates, checked with the longest RU or EN version.</li>
<li>Contrast has been measured, and statuses and charts remain understandable in monochrome.</li>
<li>Keyboard navigation, focus visibility, and text alternatives have been checked on the page. The reading order of static exports has been checked without a presenter.</li>
<li>Any video is understandable without sound, and captions have been checked for synchronization where needed. A static version is available for motion content.</li>
<li>Permissions for all assets cover the chosen channels. Credits, time limits, and terms of use are met.</li>
<li>The final file has been opened at the target size and in the target format. The public kit is clear of internal links and customer data.</li>
<li>The exact version, check results, release approval, and a link to the previous version have been recorded.</li>
</ol>
<h3 id="open">Still open</h3><ul><li>An editor for routine updates, a press contact, and the public press kit URL.</li><li>The promise and tagline from the options in chapter 03.</li><li>Print: the printer’s profile and a press proof for the CMYK and Pantone values in the logo guide.</li><li>PNG export of the 1200 × 630 announcement and a master for office editors.</li></ul></section>
```

### 15. Права: открытые вопросы и история комплекта

```html
The press contact, public press kit URL, and selection of files for release are still open. History: LICENSR/internal/notes/attachments/licensr-brand-v1.md
```

### 16. Глава 14: вводный абзац (журнал решений, редактор)

```html
<p>A brandbook change goes through four steps: draft, check on the actual material, approval, and a log entry. Yaroslav Volovyi owns the brandbook and makes the style decisions, which are recorded in the <a class="internal-doc" href="BRAND-DECISIONS.md">decision log<span class="internal-doc-mark"> (internal)</span></a>. An editor for routine updates has not been appointed. For asset sets containing the mark, record design approval and permission for the intended use separately. <a href="#rights">Approval record and open rights questions</a></p>
```

### 17. Глава 14: журнал версий, частые вопросы, 10 проверок, что ещё открыто

```html
<h3>Version history</h3><ul class="version-log"><li><b>0.5 · December 5, 2026.</b> Review blockers closed: the primary mark is stated as approved, “by EvalLens” is recorded as an endorsement block with the EvalLens logo, badges “Certified on Licensr” and “Accredited by Licensr”, AI written in Latin letters in Russian. Added tokens (<code>tokens.css</code>, <code>tokens.json</code>) and moved the site CSS onto them, do and don’t pairs for the logged decisions, two slide grids and two type scales, the container rule, mini identity, watermark, and tone. The Logo chapter is cut down to rules of use and links to the logo guide. Demo links point to slide 21, links to the archived reference are replaced.</li><li><b>0.4 · December 5, 2026.</b> One navigation with 14 chapters, chapter status shown separately from the copy, header and title matching the logo guide, dark versions of the title image and icons, shared font file, favicon and page description, labels on internal links, the term “acceptor”.</li><li><b>0.3.</b> Unified layout with the logo guide, local fonts, and Russian and English templates.</li><li><b>0.2.</b> Revised interface, full Russian and English editions, theme controls, measured logo examples and misuse illustrations from the logo guide.</li><li><b>0.1 · December 5, 2026.</b> Compiled the strategy and voice, visual guidelines, templates, and release process. See the <a class="internal-doc" href="licensr-brandbook-plan.md">revision plan<span class="internal-doc-mark"> (internal)</span></a> and <a class="internal-doc" href="brandbook/qa.md">build checks<span class="internal-doc-mark"> (internal)</span></a>.</li></ul><h3>Frequently asked questions</h3>
<dl>
<dt>Which mark file should I use for a new layout?</dt>
<dd>Open the logo guide, choose an SVG for the background and size, and check the approval record for that use.</dd>
<dt>What if a rule causes a problem in one format?</dt>
<dd>Show a sample in that format and request an exception for that version. Record the reason and scope of the exception in the log.</dd>
<dt>How do I fix a typo?</dt>
<dd>The designated editor fixes typos and broken links. Changes to the brand promise, mark, or rules require review and approval.</dd>
</dl>
<h3>10 checks before release</h3>
<ol>
<li>The name, roles, and wording match the glossary. AI is written in Latin letters. If the EvalLens logo appears, it stands as an endorsement block per logo guide chapter 09, never inside the mark.</li>
<li>Product claims have supporting evidence, and demo examples and plans are clearly labeled.</li>
<li>The mark version, clear space, size, and background suit the format. Every slide carries one orange element from the mark, chosen by the meaning of its place. If the layout includes a partner mark, both parties have approved the placement.</li>
<li>Fonts, Cyrillic character rendering, line breaks, footnotes, and links have been checked in the final file. No text runs outside cards or plates, checked with the longest RU or EN version.</li>
<li>Contrast has been measured, and statuses and charts remain understandable in monochrome.</li>
<li>Keyboard navigation, focus visibility, and text alternatives have been checked on the page. The reading order of static exports has been checked without a presenter.</li>
<li>Any video is understandable without sound, and captions have been checked for synchronization where needed. A static version is available for motion content.</li>
<li>Permissions for all assets cover the chosen channels. Credits, time limits, and terms of use are met.</li>
<li>The final file has been opened at the target size and in the target format. The public kit is clear of internal links and customer data.</li>
<li>The exact version, check results, release approval, and a link to the previous version have been recorded.</li>
</ol>
<h3 id="open">Still open</h3><ul><li>An editor for routine updates, a press contact, and the public press kit URL.</li><li>The promise and tagline from the options in chapter 03.</li><li>Print: the printer’s profile and a press proof for the CMYK and Pantone values in the logo guide.</li><li>PNG export of the 1200 × 630 announcement and a master for office editors.</li></ul>
```

### 18. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/overview.md">Product overview<span class="internal-doc-mark"> (internal)</span></a>
```

### 19. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">v8 glossary<span class="internal-doc-mark"> (internal)</span></a>
```

### 20. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design<span class="internal-doc-mark"> (internal)</span></a>
```

### 21. Внутренняя ссылка

```html
<a class="internal-doc" href="pitch/STYLE-HANDOFF.md#3-собери-по-сетке">Pitch deck specifications<span class="internal-doc-mark"> (internal)</span></a> ·
```

### 22. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/design/foundations/README.md">Design foundations<span class="internal-doc-mark"> (internal)</span></a>
```

### 23. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">Licensr glossary<span class="internal-doc-mark"> (internal)</span></a>
```

### 24. Внутренняя ссылка

```html
· <a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design<span class="internal-doc-mark"> (internal)</span></a>
```

### 25. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/STATE.md">Project status<span class="internal-doc-mark"> (internal)</span></a>,
```

### 26. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/PUBLISHING.md">Publishing guidelines<span class="internal-doc-mark"> (internal)</span></a>
```

### 27. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/product/glossary.md">Glossary<span class="internal-doc-mark"> (internal)</span></a>,
```

### 28. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/design/README.md">Design system<span class="internal-doc-mark"> (internal)</span></a>
```

### 29. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/STATE.md">Project status<span class="internal-doc-mark"> (internal)</span></a>
```

### 30. Внутренняя ссылка

```html
, <a class="internal-doc" href="pitch/STYLE-HANDOFF.md">Pitch deck styling guide<span class="internal-doc-mark"> (internal)</span></a>
```

### 31. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/processes/ui-changes.md">UI change process<span class="internal-doc-mark"> (internal)</span></a>
```

### 32. Внутренняя ссылка

```html
<a class="internal-doc" href="LICENSR/internal/wiki/processes/artifacts.md">Artifact versioning and approval rules<span class="internal-doc-mark"> (internal)</span></a>
```

### 33. Внутренняя ссылка

```html
<a class="internal-doc" href="brandbook/qa.md">Quality checks<span class="internal-doc-mark"> (internal)</span></a>
```

## Глава 10 «Движение и звук» до встраивания видеоинтро

### RU

```html
<p>В первом ролике маршрут показывает ход аттестации, а печать появляется в кадре, где эмитент выпускает сертификат. Если следом показана проверка сертификата, решение о доступе подписывайте отдельно и называйте акцептора.</p>
<h3>Старт<span class="hp">,</span> переход<span class="hp">,</span> печать</h3>
<dl>
<dt>0–240 мс · старт</dt>
<dd>Начальный узел и подпись проявляются от 0 до 100% непрозрачности. Камера стоит на месте.</dd>
<dt>240–840 мс · переход</dt>
<dd>Линия раскрывается по маршруту за 600 мс. Подпись следующего шага появляется у конечного узла.</dd>
<dt>840–1100 мс · печать</dt>
<dd>Печать проявляется и вырастает с 96 до 100% за 260 мс. Рядом появляется подпись «Сертификат выпущен».</dd>
</dl>
<p>Для трёх переходов предложена кривая <code>cubic-bezier(0.2, 0, 0, 1)</code>, она ждёт утверждения. После анимации оставьте финальный кадр как минимум на 2 секунды. Если текст длиннее двух коротких подписей, проверьте время чтения и удлините показ. Ролик запускается по кнопке, проигрывается один раз и заканчивается на финальном кадре. Уберите вспышки, тряску и отскок. Длительности и финальный кадр согласуются после просмотра пробы.</p>
<div class="demos"><button aria-controls="brand-motion" id="play-brand-motion" type="button">Показать движение</button><div aria-label="Старт, затем переход по линии, в конце печать" class="motion-run" id="brand-motion" role="img"><img loading="lazy" decoding="async" alt="" class="route-icon start" width="24" height="24" src="pitch/design/icons/start-light.svg"/><span aria-hidden="true" class="motion-line"></span><img loading="lazy" decoding="async" alt="" class="route-icon seal" width="24" height="24" src="pitch/design/icons/certificate-light.svg"/></div></div><p class="meta">Проба движения на формах Licensr. При выключенном движении сразу виден весь маршрут.</p><h3>Версия с уменьшенным движением</h3>
<p>При <code>prefers-reduced-motion: reduce</code> сразу покажите статичную схему с маршрутом, порядком шагов и итоговой подписью. Отключите прорисовку линии, масштабирование и плавные переходы. Для готового видео предложите схему рядом с кнопкой ручного запуска. Сверьте обе версии с системной настройкой. <a href="https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion">MDN о prefers-reduced-motion</a></p>
<h3>Звук</h3>
<p>Первую пробу сделайте без звука. Если видеоформату нужна озвучка, включайте её при запуске зрителем и оставьте управление громкостью. Весь смысл сохраняется в кадре и субтитрах. Звук печати, голос и музыка требуют подтверждения прав до включения в выпуск.</p>
```

### EN

```html
<p>In the first video, the route shows the assessment steps, and the seal appears when the Issuer issues the certificate. If certificate verification follows, label the access decision separately and name the Acceptor.</p>
<h3>Start<span class="hp">,</span> transition<span class="hp">,</span> seal</h3>
<dl>
<dt>0–240 ms · Start</dt>
<dd>The starting node and its label fade in from 0 to 100% opacity. The camera stays still.</dd>
<dt>240–840 ms · Transition</dt>
<dd>The line draws along the route over 600 ms. The next step's label appears at the endpoint.</dd>
<dt>840–1100 ms · Seal</dt>
<dd>The seal fades in and scales from 96 to 100% over 260 ms. The label “Certificate issued” appears beside it.</dd>
</dl>
<p>The proposed easing for all three transitions is <code>cubic-bezier(0.2, 0, 0, 1)</code>; it awaits approval. Hold the final frame for at least 2 seconds. If there is more text than two short labels, check how long it takes to read and extend the hold. The video starts when the viewer presses play, runs once, and holds on the final frame. Avoid flashes, shakes, and bounces. Confirm the timing and final frame after reviewing the motion study.</p>
<div class="demos"><button aria-controls="brand-motion" id="play-brand-motion" type="button">Play animation</button><div aria-label="A starting point, a path, and a seal at the end" class="motion-run" id="brand-motion" role="img"><img loading="lazy" decoding="async" alt="" class="route-icon start" width="24" height="24" src="pitch/design/icons/start-light.svg"/><span aria-hidden="true" class="motion-line"></span><img loading="lazy" decoding="async" alt="" class="route-icon seal" width="24" height="24" src="pitch/design/icons/certificate-light.svg"/></div></div><p class="meta">Motion study using Licensr shapes. With motion turned off, the full route appears immediately.</p><h3>Reduced-motion version</h3>
<p>When <code>prefers-reduced-motion: reduce</code> is set, show the static diagram immediately, including the route, the order of the steps, and the final label. Disable line drawing, scaling, and animated transitions. For the finished video, place the diagram beside the play button. Test both versions with the system preference. <a href="https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion">MDN on prefers-reduced-motion</a></p>
<h3>Sound</h3>
<p>Make the first motion study silent. If the format calls for narration, start it when the viewer plays the video and provide a volume control. Convey the full meaning through the visuals and captions. Confirm the rights to the seal sound, voice, and music before including them in a release.</p>
```

## Служебная разметка

Перед главой 02 в обеих версиях стоял комментарий `<!-- status: draft; authored_by: agent -->`, а в `<head>` метатег `<meta content="agent" name="authored_by"/>`. Оба убраны с публичных страниц.
