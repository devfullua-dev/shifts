import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['packages/domain/src/**/*.test.ts'],
    // Slow random properties and time limits are left out; example tests must kill on their own.
    exclude: ['**/properties.test.ts', '**/fill-timing.test.ts'],
    silent: true,
  },
})
