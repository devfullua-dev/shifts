# Зміни очікуваних значень у тестах

Запис додається в тому самому коміті, що змінює очікування.

| Тест | Було | Стало | Чому |
|---|---|---|---|
| `fills a week with %i people within two seconds` (`fill-draft.test.ts`) | у файлі тестів поведінки | той самий тест і ті самі очікування у `fill-timing.test.ts` | інструментування Stryker спотворює ліміт часу |
| `moves only when a whole number of milliseconds is configured` (`runtime.test.ts`) | перевіряв `offsetClock` і `TEST_CLOCK_OFFSET_MS` | тест видалено | тестовий годинник прибрано: e2e обходяться без нього |
| `turns an answer outside its contract into 500 and logs it without the address` (`app.test.ts`) | у лозі немає `1234` | у лозі немає `secret-in-address` | `1234` випадково траплявся у `requestId` і валив тест |
| `does not fail while Redis is away` (`queue.test.ts`) | `stop()` завершується | `jobs.stop()` завершується, а постановка задачі не кидає | `startJobs` повертає об’єкт із постановкою задачі |
| `run once when several copies start against an empty database` (`migrate.test.ts`) | 20 правил | 26 правил | міграція даних етапу 2 додала шість рядків |
| `stores under its prefix with a TTL and forgets on invalidation` (`redis.test.ts`) | префікс кешу `shifts:cache:` | `shifts:cache:v2:` | ключі кешу версіонуються: набір правил v1.0.0 не читається після оновлення |
| `fills a week with %i people within two seconds` (`fill-timing.test.ts`) | один прогін укладається в 2 с (тайм-аут тесту) | медіана п’яти прогонів менша за 2 с | один повільний прогін на завантаженій машині валив тест (2,3–2,5 с) і нічого не казав про код |
