import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Real PostgreSQL and Redis in containers, started once for the run.
    globalSetup: ['packages/db/src/testing/global-setup.ts'],
    // Database and git tests are slow on a busy machine; speed requirements set their own limit.
    testTimeout: 30_000,
    include: ['scripts/**/*.test.ts', 'packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    coverage: {
      include: ['packages/domain/src/**/*.ts'],
      exclude: ['**/*.test.ts'],
      thresholds: { lines: 90 },
    },
  },
})
