/** `pnpm e2e` runs this against a fresh `docker compose` stack (ADR 0010). */
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  // One scenario over one database: the steps build on each other.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  outputDir: '../test-results',
  reporter: [['list']],
  globalTeardown: './support/server-errors.ts',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:3000',
    // Every form of the scenario must work without JavaScript; the week grid turns it on.
    javaScriptEnabled: false,
    trace: 'retain-on-failure',
  },
})
