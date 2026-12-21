# Shifts — графіки та табель мережі кав'ярень

Три кав'ярні (дві в Києві, одна у Варшаві): тижневі графіки, вільні зміни та обміни, відмітки на
планшеті, закриття періоду й розрахункові листи. Вимоги — [docs/test-assignment-31.md](docs/test-assignment-31.md),
рішення — [docs/adr](docs/adr).

## Запуск

Потрібен лише Docker з Compose v2.

```powershell
docker compose up --build
```

Відкрийте <http://localhost:3000> і виберіть користувача з сіду. API з тієї самої адреси доступне під
`/api/` (наприклад, `/api/health`). Міграції та демо-дані накочуються самі; дані лежать у томах
`shifts_pgdata` і `shifts_redisdata` та переживають перезапуск. Почати з чистої бази:

```powershell
docker compose down --volumes
```

PIN-коди планшета демо-співробітників — `1001`–`1018`, за порядком у
[packages/db/src/seed/people.ts](packages/db/src/seed/people.ts).

Що піднімається: PostgreSQL, Redis, одноразові міграції та сід, дві копії API, дві копії воркера, web і
nginx (балансувальник із лімітами запитів) — [ADR 0010](docs/adr/0010-compose-balancer-and-e2e.md).

## Розробка й перевірки

Node.js 24, pnpm 12.30.1 (`corepack enable`), Docker для інтеграційних тестів.

```powershell
pnpm install
```

```powershell
pnpm verify
```

```powershell
pnpm mutation
```

`verify` — typecheck, lint, перевірки репозиторію та юніт-, property- й інтеграційні тести на
справжніх PostgreSQL і Redis. `mutation` — Stryker по `packages/domain`, поріг 85%.

## Простежити обмін за `requestId`

Кожен рядок логу (JSON) несе `requestId`: web створює його для дії, API приймає й передає далі, а
сповіщення зберігають його в базі.

1. Знайдіть запит одобрення в лозі балансувальника і візьміть `request_id`:

   ```powershell
   docker compose logs lb | Select-String "swaps"
   ```

2. Усі рядки всіх сервісів з цим ідентифікатором:

   ```powershell
   docker compose logs | Select-String "<request_id>"
   ```
