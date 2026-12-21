import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Real PostgreSQL and Redis in containers, started once for the run.
    globalSetup: ['packages/db/src/testing/global-setup.ts'],
    // Database and git tests are slow on a busy machine; speed requirements set their own limit.
    testTimeout: 30_000,
    // Every file copies its own database; eleven workers at once crashed a worker on a 12-thread machine.
    maxWorkers: 4,
    include: ['scripts/**/*.test.ts', 'packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    // The time limit of filling a draft is measured alone, by `vitest.timing.config.ts`.
    exclude: ['**/fill-timing.test.ts', '**/node_modules/**'],
    coverage: {
      include: ['packages/domain/src/**/*.ts'],
      exclude: ['**/*.test.ts'],
      thresholds: { lines: 90 },
    },
  },
})
