/** Single list of places where an otherwise forbidden construct is allowed (ADR 0001, 0002, 0009). */
export const clockFiles = ['packages/db/src/clock.ts', 'apps/web/src/clock.ts']
export const configFiles = ['apps/*/src/config.ts']
export const defaultExportFiles = [
  'eslint.config.js',
  'vitest.config.ts',
  'vitest.mutation.config.ts',
  'vitest.timing.config.ts',
  'e2e/playwright.config.ts',
  'e2e/support/server-errors.ts',
  'apps/web/next.config.ts',
  'apps/web/app/**/{page,layout,error,not-found,loading,manifest,default,template}.{ts,tsx}',
]
export const rawSqlFiles = ['packages/db/src/sql/**']
export const redisFiles = ['packages/db/src/redis/**']
export const timeZoneFiles = ['packages/domain/src/time.ts', 'packages/domain/src/time.test.ts']
