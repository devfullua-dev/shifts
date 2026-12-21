import { defineConfig } from 'vitest/config'

// Speed limits run alone, after the other tests: beside them a limit of seconds measures the
// load of the machine, not the code.
export default defineConfig({
  test: {
    include: ['packages/domain/src/**/fill-timing.test.ts'],
    fileParallelism: false,
  },
})
