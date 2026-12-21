import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Real PostgreSQL and Redis in containers, started once for the run.
    globalSetup: ['packages/db/src/testing/global-setup.ts'],
    include: ['scripts/**/*.test.ts', 'packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    coverage: {
      include: ['packages/domain/src/**/*.ts'],
      exclude: ['**/*.test.ts'],
      thresholds: { lines: 90 },
    },
  },
})
