# Зміни очікуваних значень у тестах

Запис додається в тому самому коміті, що змінює очікування.

| Тест | Було | Стало | Чому |
|---|---|---|---|
| `fills a week with %i people within two seconds` (`fill-draft.test.ts`) | у файлі тестів поведінки | той самий тест і ті самі очікування у `fill-timing.test.ts` | інструментування Stryker спотворює ліміт часу |
| `moves only when a whole number of milliseconds is configured` (`runtime.test.ts`) | перевіряв `offsetClock` і `TEST_CLOCK_OFFSET_MS` | тест видалено | тестовий годинник прибрано: e2e обходяться без нього |
