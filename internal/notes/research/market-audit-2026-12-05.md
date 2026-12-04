---
schema_version: 2
id: "NOTE-0010"
project: "licensr"
kind: "note"
title: "Рынок аудита AI-агентов и TAM/SAM/SOM для Licensr"
status: "draft"
authored_by: "agent"
owner: null
updated_at: "2026-12-05"
verified_at: null
sources: []
approved_by: null
approval_ref: null
source_system: "file"
source_id: "licensr-market-audit-2026-12-05"
source_url: null
source_revision: null
occurred_at: "2026-12-05"
feature_ids: []
---

# Рынок аудита AI-агентов и TAM/SAM/SOM для Licensr

Ресерч к питчу ETHGlobal Agentic Markets (сдача 06.12.2026). Все цифры собраны 05.12.2026. Ссылки в разделе «Источники», номер в квадратных скобках.

Метки достоверности:
- **[П]** подтверждено первоисточником (сайт стандарта, компании, аналитика, госотчёт), страницу открывал сам;
- **[П*]** первоисточник найден, но страница отдала 403, цифра взята из выдержки поиска и совпадает во вторичных публикациях;
- **[В]** вторичный источник (отраслевой блог, агрегатор, вендор, СМИ);
- **[Н]** не подтверждено, публичных данных нет;
- **[Р]** мой расчёт из цифр источника;
- **[Д]** допущение, не факт.

## Короткие выводы для слайдов

1. Сертификация AI-агента сегодня стоит десятки тысяч долларов и занимает недели или месяцы. AIUC-1: цену не публикуют, процесс 4-12 недель, сертификат на 12 месяцев с повторными тестами раз в квартал [1][2][3]. ISO/IEC 42001: аудит $20-40 тыс. в первый год, затем $13-20 тыс. в год [9], внедрение 4-12 месяцев [10]. SOC 2 Type II: $30-80 тыс., первый отчёт около года [11]. Разовый AI red teaming: $6-45 тыс. и выше [13].
2. Выдать признанный сертификат может узкий круг. Стандарт для агентов AIUC-1 принадлежит одной компании, которая сама проводит технические тесты; аккредитованных аудиторов к ноябрю 2026 года шесть, полностью аккредитованы три [1][4]. За год с небольшим AIUC-1 получили 8 продуктов [4][5]. ISO/IEC 42001 за два года набрал 271 сертификат на весь мир [16].
3. Слово «монополия» не выдерживает проверки: у ISO 42001 десятки органов сертификации (20 только в реестре ANAB) [14]. Точнее так: «у каждого стандарта свой владелец и короткий список допущенных проверяющих, а методологию эксперта нельзя превратить в признанный сертификат без них».
4. Рынок AI-агентов: $7,6-8,0 млрд в 2025 году, $10,9-11,6 млрд в 2026 году, около $48-55 млрд к 2030 году, рост 43-50% в год (MarketsandMarkets, BCC, Grand View, Precedence) [17][18][19][20]. Gartner считает расходы на AI-агентов и ассистентов: $29,2 млрд в 2026 году и $65,5 млрд в 2027 году [21].
5. Рынок тестирования и сертификации AI: $4,8 млрд в 2025 году, $22,6 млрд к 2032 году, рост 24,6% в год (MarketsandMarkets) [24]. Узкий сегмент независимой (third-party) проверки AI: $0,71 млрд в 2025 году [25]. Традиционный рынок TIC (тестирование, инспекция, сертификация): $254 млрд в 2026 году [29].
6. Экономика агентов уже видна в цепочке: 2,2-2,4 млн регистраций агентов по ERC-8004 [32][33], 211 млн транзакций x402 на $44 млн [34]. Но цифры шумные: 69% регистраций ERC-8004 от одного источника, больше половины транзакций x402 пришлись на спекулятивную волну конца 2025 года [33][35].
7. Компании масштабируют агентов: 40% крупных организаций уже вывели агентов хотя бы в одну функцию (McKinsey, 2026) [38]. Gartner ждёт, что к концу 2026 года 40% корпоративных приложений получат встроенных агентов [37].
8. Оценка для Licensr: TAM около $14 млрд (2030, тестирование и сертификация AI), SAM $1,4-2,9 млрд (часть, которая касается агентов), SOM на третий год работы $0,18-1,4 млн выручки при обороте через платформу $0,45-4,5 млн. Формулы и допущения в таблице ниже.

## A. Внешний аудит и сертификация AI-агентов сегодня

### A1. AIUC-1

| Параметр | Значение | Источник | Метка |
|---|---|---|---|
| Цена | Публичной цены нет. Плата AIUC зависит от сложности агента, его возможностей и «радиуса поражения», удобства тестового доступа. Плата AIUC и плата аудитора выставляются отдельно | [1], [3] | [П] |
| Срок | Около 10 недель от старта до сертификата, по таблице фаз до 12-й недели; старт примерно через 8 недель после подписания | [1] | [П] |
| Срок по версии Schellman | «Обычно 4-8 недель» | [2] | [П] |
| Тесты | 1 000-5 000 тестовых сценариев red teaming на агента; около 5 000 комбинаций рисков и атак | [5], [6] | [П], [В] |
| Срок действия | 12 месяцев, затем ежегодный повторный аудит | [1], [5] | [П] |
| Поддержание | Технические тесты не реже раза в квартал; стандарт обновляется раз в квартал | [1], [5] | [П] |
| Кто выдаёт | Технические тесты делает AIUC (или аккредитованный орган технической оценки), аудит делает аккредитованная аудиторская фирма, сертификат подписывает AIUC | [1], [4], [7] | [П], [В] |
| Аудиторы | Первый аккредитованный: Schellman (объявлено 03.02.2026). На 17.11.2026 в каталоге: полностью A-LIGN, Schellman, Sensiba; временно (provisional) BDO USA, Coalfire, Grant Thornton. Источники расходятся по статусам; партнёрства также заявляли BSI и LRQA | [4], [5], [8] | [П] Schellman, [В] остальное |
| Сертифицированные продукты | На сайте AIUC: Cursor, Fin, ElevenLabs, Harvey, UiPath, KPMG, плюс Sierra (17.09.2026). Каталог soc2auditors добавляет Lovable. Итого 8 названных, общего счётчика нет | [5], [4], [6] | [П] |
| Первый сертифицированный | ElevenLabs, 18.02.2026 | [5] | [П] |
| Компания AIUC | Посевной раунд $15 млн (июль 2025, NFDG Ната Фридмана), серия A $40 млн (15.09.2026, Ribbit Capital), всего $55 млн | [6], [26] | [В] |
| Связка с SOC 2 | 19.10.2026 AICPA и AIUC объявили совместную проверку SOC 2 + AIUC-1; цена не раскрыта, полный запуск ожидается в начале 2027 года | [7] | [В] |
| Страховка | Сертификат может подкрепляться страховкой до $50 млн (пример ElevenLabs) | [15] | [В] |

### A2. Ценовые ориентиры по смежным сертификациям

| Что | Цена | Срок | Источник | Метка |
|---|---|---|---|---|
| ISO/IEC 42001, аудит органа сертификации | Первый год (Stage 1 + Stage 2): от $20 тыс. до $40-49 тыс.; годы 2-3 (надзорные аудиты): $13-20 тыс. и выше в год. Без затрат на внедрение | Цикл сертификата 3 года | [9] (FAQ Schellman) | [П*] |
| ISO/IEC 42001, полный бюджет малой компании | $15-60 тыс. в первый год (оценки консультантов сильно расходятся, независимого бенчмарка нет) | 4-6 месяцев для малых и средних, 6-12 месяцев для крупных | [10] | [В] |
| SOC 2 Type II | $30-80 тыс. (Scrut); только плата аудитору $20-50 тыс. (CPA-фирма The Pun Group) | Окно наблюдения 3-12 месяцев, обычно 6; первый отчёт около 12 месяцев | [11], [12] | [В] |
| AI red teaming / тест безопасности LLM | Диапазон рынка $6-45 тыс. и выше; средняя проверка $30-50 тыс.; red team как услуга $16-100 тыс. за проект | Разово, без сертификата | [13] | [В], цифры вендоров |

Вывод для слайда: проверка AI-системы внешним аудитором обходится в $20-80 тыс. за первый год и занимает от 4 недель (AIUC-1 при готовой инфраструктуре) до 12 месяцев (ISO 42001, SOC 2 Type II с нуля). Почти все цены, кроме FAQ Schellman, взяты у вендоров и консультантов, это ориентир, а не прайс.

### A3. Насколько рынок концентрирован

Факты:
- AIUC-1: одна компания пишет стандарт, сама проводит технические тесты и подписывает сертификат [1][3]. В феврале 2026 года был ровно один аккредитованный аудитор [4][8]. К ноябрю 2026 года их шесть, из них три полностью аккредитованы [4] [В].
- ISO/IEC 42001: стандарт один, но органов сертификации много. В реестре ANAB 20 органов на октябрь 2026 года, всего по десяти аккредиторам около 56 органов на 19.11.2026 [14] [В]. Отдельный стандарт ISO/IEC 42006 о требованиях к таким органам вышел только в 2025 году [15].
- Выдано мало: 271 действующий сертификат ISO/IEC 42001 на весь мир на 31.12.2025, из них 100 в США [16] [В, по данным ISO Survey 2025]. BSI в ноябре 2026 года выдал свой 50-й сертификат 42001 [П*, пресс-релиз BSI открыть не удалось].
- CSA добавил AIUC-1 в реестр STAR в июне 2026 года и делает свою схему сертификации агентов, пилот в 2026 году [15] [В].
- Великобритания, ноябрь 2024: «в Великобритании сейчас нет полностью действующих схем сертификации для AI assurance»; 524 фирмы на рынке, из них 84 специализированных [27] [П].
- ЕС: по данным eyreACT, к началу 2026 года лишь три страны полностью назначили нужные органы по AI Act, нотифицированных органов для высокорисковых систем почти нет [15] [В].

Оценка формулировок:
- «Монополия» завышено. У ISO 42001 десятки проверяющих, у AIUC-1 уже шесть аудиторов, есть CSA STAR.
- «Несколько компаний, у каждой свой стандарт» в целом верно на уровне владельцев стандартов (AIUC, ISO, CSA), но неверно на уровне проверяющих.
- Защитимая формулировка: «Признанный сертификат для AI-агента сегодня могут выдать единицы. У каждого стандарта свой владелец и короткий список допущенных аудиторов. Эксперту со своей методологией некуда её встроить». Её поддерживают [1], [4], [16], [27].
- Отдельный аргумент в пользу Licensr из отчёта CSA (сентябрь 2026): открыт вопрос, могут ли страховка и автоматизированные системы оценки дополнить или заменить классический аудит [15] [В, документ помечен как подготовленный с помощью AI и без официального ревью CSA].

## B. Размер рынка

### B1. Рынок AI-агентов

| Аналитик | 2025 | 2026 | 2030 | Рост в год | Дата отчёта | Метка |
|---|---|---|---|---|---|---|
| MarketsandMarkets [17] | $7,84 млрд | | $52,62 млрд | 46,3% (2025-2030) | апрель 2025 | [П] |
| BCC Research [18] | $8,0 млрд | | $48,3 млрд | 43,3% (2025-2030) | 05.01.2026 | [П] |
| Grand View Research [19] | $7,6 млрд | $10,9 млрд | около $54,6 млрд [Р]; $182,9 млрд к 2033 | 49,6% (2026-2033) | июнь 2026 | [П], 2030 [Р] |
| Precedence Research [20] | | $11,55 млрд | около $49,1 млрд [Р]; $294,66 млрд к 2035 | 43,57% (2026-2035) | 01.07.2026 | [П], 2030 [Р] |
| Gartner, расходы «AI Agents and Assistants» [21] | $16,5 млрд | $29,2 млрд | | $65,5 млрд в 2027 | 16.09.2026 | [П*] |

Разброс: 2025 год $7,6-8,0 млрд (5%), 2030 год $48-55 млрд (около 15%). Gartner считает шире (расходы, включая потребительских агентов), поэтому его цифры в 2-3 раза выше. Во вторичных источниках встречаются $201,9-206,5 млрд «расходов на агентное ПО» от Gartner на 2026 год [22] [В]: это другое определение, сравнивать нельзя, первоисточник не найден.

Расчёт 2030 для Grand View: 10,9 × 1,496^4 ≈ 54,6. Для Precedence: 11,55 × 1,4357^4 ≈ 49,1.

### B2. AI governance, assurance, аудит, безопасность AI

| Сегмент | Цифры | Источник | Метка |
|---|---|---|---|
| Тестирование и сертификация AI (услуги: валидация моделей, аудит смещений, red teaming, сертификация по ISO 42001, сертификация продуктов; включает агентный AI) | $4,8 млрд (2025) до $22,6 млрд (2032), 24,6% в год (2026-2032). Северная Америка $1,85 млрд, Европа $1,28 млрд (2025) | MarketsandMarkets [24] | [П]. На странице дата отчёта «январь 2027», это странно, проверить |
| Независимая (third-party) проверка AI | $0,71 млрд (2025) до $10,18 млрд (2034), 34,5% в год | Polaris [25] | [П]. Сниппет поиска давал $0,68 млрд и 37,2%, страница показывает другое |
| Защита AI (Securing AI) | $4,8 млрд в 2027 году, +68,7% к 2026 году (значит около $2,85 млрд в 2026 [Р]); около $7,7 млрд в 2028 году | Gartner, 26.08.2026 [23] | [П*] |
| Платформы AI governance | $275 млн (2026) до $462 млн (2027) по отчёту о защите AI; в отчёте от февраля 2026 года $492 млн (2026) и больше $1 млрд к 2030 году | Gartner [23], [28] | [П*], определения разные |
| AI TRiSM (доверие, риски, безопасность) | $7,44 млрд к 2030 году, 21,6% в год | Grand View (через выдачу поиска) | [В] |
| Рынок AI assurance Великобритании | £1,01 млрд валовой добавленной стоимости (2024), может превысить £6,53 млрд к 2035 году | DSIT [27] | [П] |

### B3. TIC как аналогия

| Показатель | Значение | Источник | Метка |
|---|---|---|---|
| Мировой рынок TIC | $254,41 млрд (2026) до $306,13 млрд (2031), 3,8% в год | MarketsandMarkets [29] | [П] |
| Другие оценки 2025 года | $239-273 млрд (Fortune Business Insights $259,55 млрд, GMI $272,9 млрд) | [30] | [В] |
| Доля сертификации | Точной доли не нашёл. Тестирование крупнейший сегмент (около 50%). Сертификация растёт быстрее всех: 5,0% в год (MarketsandMarkets, 2026-2031), 6,25% (Mordor) | [29], [30] | [Н] доля, [В] темпы |

Как использовать: AI-сертификация сейчас около 2% от TIC ($4,8 млрд против $240-250 млрд) [Р], но растёт в 6 раз быстрее (24,6% против 3,8%) [Р].

### B4. Объём экономики агентов

| Показатель | Значение | Дата | Источник | Метка |
|---|---|---|---|---|
| Регистрации агентов ERC-8004 | 2 377 281 в 24 сетях, Base 1 234 735. 69,3% регистраций с 25.01.2026 от одного источника (centralcity.ai). Это регистрации, а не активные агенты | 03.12.2026 | agenteconomy.to [33] | [В], ончейн-трекер |
| То же, другой трекер | 2 238 424 агента в 29 сетях, 909 057 отзывов в реестре репутации | снимок 05.12.2026 | 8004scan [32] | [В] |
| Статус ERC-8004 | Draft в реестре EIP; реестры identity и reputation развёрнуты, реестра валидации в сети нет | 2026 | [31] | [П] статус, [В] развёртывание |
| x402, накопленно | 211 020 534 транзакции, $44,15 млн, 12 сетей, 18 фасилитаторов | 04.12.2026 | agenteconomy.to [34] | [В] |
| x402, по месяцам | Ноябрь 2025: 52,6 млн транзакций, $20,5 млн; декабрь 2025: 54,2 млн, $9,4 млн; октябрь 2026: 5,1 млн, $274 тыс. Больше половины всех транзакций пришлось на волну токена PING в конце 2025 года | 03.11.2026 | Fireblocks [35] | [В] |
| x402, ноябрь 2026, только проверенные фасилитаторы | 8,13 млн платежей, $15,87 млн, +93,8% к октябрю | ноябрь 2026 | Paymentscan [36] | [В]. С Fireblocks по октябрю расходится в 10 раз по объёму ($2,8 млн против $0,27 млн), трекеры считают по-разному |
| Visa | Больше 100 партнёров в Visa Intelligent Commerce, «сотни» агентских транзакций (декабрь 2025); живые транзакции с 30+ банками-эмитентами в Европе (июль 2026); программа Agentic Ready: 175+ эмитентов в 45 странах (ноябрь 2026). Объём агентских платежей Visa не публикует, в годовом отчёте 10-K за 2026 финансовый год цифр нет | 2025-2026 | Visa [39], [40] | [П*] |
| Mastercard Agent Pay | Объёма не нашёл. Запуск в апреле 2025 года, живые транзакции в Гонконге и Таиланде, пилот с Santander | 2025-2026 | вторичные обзоры | [Н] объём |
| Агентная торговля, прогноз | До $1 трлн выручки через агентов в розничной торговле США к 2030 году, $3-5 трлн в мире (только товары) | 2025 | McKinsey [41] | [П*] |
| Компании с агентами | 40% крупных организаций масштабируют агентов хотя бы в одной функции (было 27%), малые остались на 22% | опрос май-июнь 2026 | McKinsey State of AI 2026 [38] | [П*], страница не открылась по таймауту |
| Приложения с агентами | 40% корпоративных приложений с встроенными агентами к концу 2026 года (меньше 5% в 2025) | 26.08.2025 | Gartner [37] | [П*] |
| Salesforce Agentforce | 18 500 сделок с запуска, из них 9 500 платных (Q3 FY26) | 03.12.2025 | Salesforce [42] | [П*] |
| Microsoft | Около 90% компаний Fortune 500 имеют активных агентов на low-code инструментах Microsoft (звонок 29.04.2026); 230 000+ организаций в Copilot Studio (апрель 2025) | 2025-2026 | [43] | [В] |

## TAM / SAM / SOM для Licensr

Логика: TAM и SAM считаю как рынок расходов на проверку AI (сверху вниз). SOM считаю как выручку Licensr (снизу вверх). Licensr берёт не весь чек, а комиссию и платформенную плату, поэтому SOM надо сравнивать с SAM через оборот (GMV), а не через выручку.

| Уровень | Формула | Базовый вариант | Консервативный вариант | Основание |
|---|---|---|---|---|
| TAM, 2025 | Рынок тестирования и сертификации AI | $4,8 млрд | $0,71 млрд (только независимая проверка AI, Polaris) | [24] [П], [25] [П] |
| TAM, 2030 | 4,8 × 1,246^5 | около $14,4 млрд [Р] | 0,71 × 1,345^5 ≈ $3,1 млрд [Р] (CAGR Polaris дан с 2026 года, приближение) | [24], [25] |
| SAM, 2030 | TAM 2030 × доля, относящаяся к агентам | 14,4 × 20% ≈ $2,9 млрд | 14,4 × 10% ≈ $1,4 млрд | Доля [Д]. Точной доли агентного AI в отчёте MarketsandMarkets на открытой странице нет [Н] |
| Сверка SAM | Расходы на AI-агентов (Gartner, 2027) × доля проверки и сертификации | 65,5 × 3% ≈ $2,0 млрд | 65,5 × 2% ≈ $1,3 млрд | [21] [П*], доля [Д] |
| SOM, оборот (3-й год работы) | Эмитенты × агентов на эмитента в год × цена за агента в год | 25 × 30 × $6 000 = $4,5 млн | 10 × 15 × $3 000 = $0,45 млн | Все множители [Д] |
| SOM, выручка Licensr | Оборот × комиссия + эмитенты × платформенная плата + компании × внутренняя оценка | $4,5 млн × 15% + 25 × $12 000 + 15 × $30 000 = $675 тыс. + $300 тыс. + $450 тыс. ≈ **$1,43 млн** | $0,45 млн × 10% + 10 × $6 000 + 5 × $15 000 = $45 тыс. + $60 тыс. + $75 тыс. ≈ **$0,18 млн** | Все множители [Д] |
| Доля SOM в SAM (по обороту) | Оборот / SAM | 4,5 / 2 900 ≈ 0,16% | 0,45 / 1 400 ≈ 0,03% | [Р] |

Допущения SOM и чем они подкреплены:
- 25 эмитентов в базе, 10 в консервативном [Д]. Ориентир: у AIUC-1 за год шесть аудиторов, у ISO 42001 около 56 органов за три года [4][14]. Licensr открыт для любого эксперта с методологией, но 25 активных эмитентов на третий год остаётся гипотезой.
- 30 сертифицированных агентов на эмитента в год (750 всего), в консервативном 15 (150 всего) [Д]. Сверка: AIUC-1 сертифицировал 8 продуктов за год, ISO 42001 набрал 271 сертификат за два года во всём мире [4][16]. Базовый вариант почти в 3 раза больше мирового запаса сертификатов ISO 42001 на конец 2025 года. Это оправдано только если автоматическая оценка дешевле и быстрее в разы; консервативный вариант ближе к наблюдаемым темпам.
- Цена $6 000 за агента в год (первичная оценка плюс ежеквартальные переоценки), в консервативном $3 000 [Д]. Это в 3-10 раз ниже ориентиров: аудит ISO 42001 $20-40 тыс. в первый год, red teaming $6-45 тыс. за проект [9][13].
- Комиссия Licensr 15% и 10% [Д]. Платформенная плата эмитента $12 000 и $6 000 в год [Д]. Внутренняя оценка агентов для компаний: 15 клиентов по $30 000 и 5 по $15 000 в год [Д].
- Акцептор не платит (решение команды от 05.12.2026), в расчёт не входит.

Что можно говорить на слайде: «TAM около $14 млрд к 2030 году (тестирование и сертификация AI, MarketsandMarkets), SAM $1,4-2,9 млрд (проверка агентов), цель на третий год: $0,2-1,4 млн выручки». Слово «допущение» рядом с SOM лучше оставить.

## Что не удалось подтвердить

- Цену сертификации AIUC-1. Её не публикуют ни AIUC, ни аудиторы, ни AICPA [1][3][7].
- Общее число сертифицированных по AIUC-1. Счётчика нет, есть только список названий.
- Долю сертификации в рынке TIC и долю агентного AI в рынке тестирования и сертификации AI.
- Объём агентских платежей Visa и Mastercard. Компании его не раскрывают.
- Цифры Gartner $201,9-206,5 млрд «расходов на агентное ПО» в 2026 году: только вторичные источники.
- Пресс-релизы Gartner, Visa, BSI, McKinsey отдали 403 или таймаут, цифры взяты из выдержек поиска и совпадают в нескольких вторичных публикациях (метка [П*]).
- Число активных агентов ERC-8004: трекеры считают регистрации, а не активность.

## Источники

1. AIUC-1, Scope and price (руководство для аудиторов), открыто 05.12.2026: https://standard.aiuc-1.com/auditors/introduce-and-scope/scope-and-price
2. Schellman, What Is AIUC-1?, 29.04.2026, обновлено 26.06.2026: https://www.schellman.com/blog/ai-governance/what-is-aiuc-1
3. Polara Labs, AIUC-1 certification cost, 2026: https://www.polaralabs.com/aiuc-1/cost
4. soc2auditors.org, AIUC-1: Who Can Audit You, проверено 21.10.2026, таблицы на 17.11.2026: https://soc2auditors.org/frameworks/aiuc-1/
5. AIUC-1, официальный сайт, обновлён 15.10.2026: https://www.aiuc-1.com/
6. SiliconANGLE, AIUC raises $40M, 15.09.2026: https://siliconangle.com/2026/09/15/ai-agent-certification-startup-aiuc-raises-40m-to-begin-auditing-frontier-models/
7. Accounting Today, New AI assurance certification combines SOC 2, AIUC-1, октябрь 2026: https://www.accountingtoday.com/news/new-ai-assurance-certification-combines-soc-2-aiuc-1 ; ComplyJet, AIUC-1 Certification: https://www.complyjet.com/blog/aiuc-1-certification
8. Schellman, Schellman becomes the first accredited auditor for AIUC-1: https://www.schellman.com/blog/news/schellman-becomes-the-first-accredited-auditor-for-aiuc-1 ; Sensiba: https://sensiba.com/company/news/sensiba-achieves-provisional-aiuc-1-auditor-accreditation/ ; LRQA: https://www.lrqa.com/en-gb/latest-news/lrqa-partners-with-aiuc-1/
9. Schellman, ISO 42001 Frequently Asked Questions: https://schellman.com/video/iso-certifications/iso-42001-frequently-asked-questions (цифры также в https://iso42001guide.com/, проверено 19.11.2026)
10. SureCloud, ISO 42001 Certification Guide: https://www.surecloud.com/resource-hub/iso-42001-certification-guide ; CertPro: https://certpro.com/hub/iso-42001/certification/iso-42001-certification-cost/ ; Advisera: https://advisera.com/articles/iso-42001-certification/
11. Scrut, SOC 2 cost 2026: https://www.scrut.io/soc-2/cost-of-soc-2-audit
12. Konfirmity, SOC 2 audit cost (цитирует The Pun Group): https://www.konfirmity.com/blog/soc-2-audit-cost ; Secureframe: https://secureframe.com/hub/soc-2/audit-cost.md
13. Stingrai, AI/LLM pentest cost drivers 2026: https://www.stingrai.io/blog/ai-llm-pentest-cost-drivers-2026 ; Repello: https://repello.ai/blog/ai-red-teaming-vendor-pricing ; Synack: https://www.synack.com/?p=27316
14. iso42001guide.com, 56 bodies, проверено 19.11.2026: https://iso42001guide.com/ ; atoro.io: https://atoro.io/iso-42001-certification-bodies/
15. Cloud Security Alliance, Who Assures the Assurers? Third-Party AI Assessment Standards, 27.09.2026: https://labs.cloudsecurityalliance.org/wp-content/uploads/2026/09/CSA_research_note_third_party_ai_assurance_standards_20260927-csa-styled.pdf
16. CSQA, ISO Survey 2025, 21.10.2026: https://www.csqa.it/en-us/press/iso-survey-2025-certificazioni-in-aumento-del-10,9-nel-mondo ; разбивка по странам: https://www.glocalinsight.com/blog/iso-42001-certification-statistics-2025/ ; ISO Survey: https://www.iso.org/the-iso-survey.html ; BSI, 50-й сертификат 42001, ноябрь 2026: https://www.bsigroup.com/en-US/insights-and-media/media-center/press-releases/2026/november/bsi-awards-its-50th-iso-iec-42001-certificate/
17. MarketsandMarkets, AI Agents Market, апрель 2025: https://www.marketsandmarkets.com/Market-Reports/ai-agents-market-15761548.html
18. BCC Research, пресс-релиз 05.01.2026: https://www.bccresearch.com/pressroom/ait/ai-agents-market-to-grow-433-annually
19. Grand View Research, AI Agents Market, июнь 2026: https://www.grandviewresearch.com/industry-analysis/ai-agents-market-report
20. Precedence Research, AI Agents Market, 01.07.2026: https://www.precedenceresearch.com/ai-agents-market
21. Gartner, Worldwide AI spending to grow 49.5% in 2026, 16.09.2026: https://www.gartner.com/en/newsroom/press-releases/2026-09-16-gartner-forecasts-worldwide-ai-spending-to-grow-49-point-5-percent-in-2026
22. Software Strategies Blog, обзор прогнозов агентного AI, 2026: https://softwarestrategiesblog.com/2026/02/26/roundup-of-agentic-ai-forecasts-and-market-estimates-2026/
23. Gartner, Securing AI market $4.8B in 2027, 26.08.2026: https://www.gartner.com/en/newsroom/press-releases/2026-08-26-gartner-forecasts-the-market-for-securing-ai-will-reach-almost-5-billion-in-2027 ; пересказ: https://itbrief.com.au/story/gartner-sees-securing-ai-market-hit-usd-4-8bn-in-2027
24. MarketsandMarkets, AI Testing & Certification Service Market: https://www.marketsandmarkets.com/Market-Reports/ai-testing-certification-service-market-130777429.html
25. Polaris Market Research, Third Party AI Assurance Services Market: https://www.polarismarketresearch.com/press-releases/third-party-ai-assurance-services-market
26. Fortune, AIUC $15M seed, 23.07.2025: https://fortune.com/2025/07/23/ai-agent-insurance-startup-aiuc-stealth-15-million-seed-nat-friedman/
27. UK DSIT, Assuring a Responsible Future for AI, 06.11.2024: https://www.gov.uk/government/publications/assuring-a-responsible-future-for-ai/assuring-a-responsible-future-for-ai
28. Gartner, Global AI regulations fuel billion-dollar market for AI governance platforms, 17.02.2026: https://www.gartner.com/en/newsroom/press-releases/2026-02-17-gartner-global-ai-regulations-fuel-billion-dollar-market-for-ai-governance-platforms
29. MarketsandMarkets, TIC Market, март 2026: https://marketsandmarkets.com/PressReleases/testing-inspection-certification.asp
30. Fortune Business Insights, TIC: https://www.fortunebusinessinsights.com/segmentation/testing-inspection-certification-tic-market-104939 ; GMI: https://www.gminsights.com/industry-analysis/testing-inspection-certification-tic-market ; Mordor: https://www.mordorintelligence.com/industry-reports/industrial-and-manufacturing-testing-inspection-and-certification-market
31. EIP-8004: https://eips.ethereum.org/EIPS/eip-8004 ; контракты: https://github.com/erc-8004/erc-8004-contracts
32. 8004scan, снимок 05.12.2026: https://8004scan.io/
33. agenteconomy.to, ERC-8004, на 03.12.2026: https://agenteconomy.to/erc-8004
34. agenteconomy.to, x402, на 04.12.2026: https://agenteconomy.to/x402
35. Fireblocks, The Agent Economy by the Numbers, 03.11.2026: https://www.fireblocks.com/blog/agent-economy-numbers-x402-data
36. Paymentscan, x402 Payments by Facilitator: https://paymentscan.xyz/agentic/x402
37. Gartner, 40% of enterprise apps will feature task-specific AI agents by 2026, 26.08.2025: https://www.gartner.com/en/newsroom/press-releases/2025-08-26-gartner-predicts-40-percent-of-enterprise-apps-will-feature-task-specific-ai-agents-by-2026-up-from-less-than-5-percent-in-2025
38. McKinsey, The State of AI: Global Survey 2026: https://www.mckinsey.com/capabilities/quantumblack/our-insights/the-state-of-ai
39. Visa, Visa and Partners Complete Secure AI Transactions, декабрь 2025: https://usa.visa.com/about-visa/newsroom/press-releases.releaseId.21961.html
40. Visa, Expands Agentic Ready, ноябрь 2026: https://usa.visa.com/about-visa/newsroom/press-releases.releaseId.22986.html ; Visa 10-K FY2026: https://www.sec.gov/Archives/edgar/data/0001403161/000140316126000134/v-20260930.htm
41. McKinsey, The agentic commerce opportunity, 2025: https://www.mckinsey.com/industries/retail/our-insights/the-agentic-commerce-opportunity-how-ai-agents-are-ushering-in-a-new-era-for-consumers-and-merchants
42. Salesforce, FY26 Q3 results, 03.12.2025: https://www.salesforce.com/news/press-releases/2025/12/03/fy26-q3-earnings/
43. Microsoft FY26 Q3 earnings call, 29.04.2026: https://cdn-dynmedia-1.microsoft.com/is/content/microsoftcorp/TranscriptQandAFY26Q3 ; CX Today, 230 000 организаций: https://www.cxtoday.com/contact-center/microsoft-hits-1mn-custom-ai-agent-milestone-with-230000-organizations-using-copilot-studio/
