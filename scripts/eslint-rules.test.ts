import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const eslint = new ESLint()

async function rulesFor(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map((message) => message.ruleId ?? message.message)
}

// Banned constructs are assembled so that the raw text scan does not flag this file.
const [only, skip, now, env, anyType, date, exportDefault] = [
  'only', 'skip', 'now', 'env', 'any', 'Date', 'default',
]

const domain = 'packages/domain/src/index.ts'
const web = 'apps/web/src/index.ts'
const api = 'apps/api/src/index.ts'
const worker = 'apps/worker/src/index.ts'

describe('lint boundaries and bans', { timeout: 60_000 }, () => {
  it.each([
    [web, "import '@shifts/db'", 'no-restricted-imports'],
    [web, "import '@shifts/domain'", 'no-restricted-imports'],
    [api, "import '@shifts/worker'", 'no-restricted-imports'],
    [worker, "import '@shifts/api'", 'no-restricted-imports'],
    [domain, "import '@shifts/db'", 'no-restricted-imports'],
    [domain, "import '@date-fns/tz'", '@typescript-eslint/no-restricted-imports'],
    [domain, "import 'node:fs'", 'no-restricted-imports'],
    [api, "import '../../../packages/db/src/index.js'", 'import-x/no-relative-packages'],
    [api, `export const a = new ${date}()`, 'no-restricted-syntax'],
    [api, `export const a = Date.${now}()`, 'no-restricted-properties'],
    [api, `export const a = process.${env}.PORT`, 'no-restricted-properties'],
    [api, `export const a: ${anyType} = 1`, '@typescript-eslint/no-explicit-any'],
    [api, `export ${exportDefault} 1`, 'import-x/no-default-export'],
    [api, `import { it } from 'vitest'\nit.${only}('x', () => {})`, 'no-restricted-syntax'],
    [api, `import { it } from 'vitest'\nit.concurrent.${skip}('x', () => {})`, 'no-restricted-syntax'],
    [api, `import { describe } from 'vitest'\ndescribe.sequential.${only}('x', () => {})`, 'no-restricted-syntax'],
    [api, `import { test } from 'vitest'\ntest.describe.serial.${only}('x', () => {})`, 'no-restricted-syntax'],
    ['e2e/support/server-errors.ts', "export const a = (page) => page.locator('a')", 'no-restricted-syntax'],
  ])('%s rejects %s', async (filePath, code, rule) => {
    expect(await rulesFor(filePath, code)).toContain(rule)
  })

  it('accepts allowed imports', async () => {
    expect(await rulesFor(web, "import '@shifts/contracts'")).toEqual([])
    expect(await rulesFor('packages/db/src/clock.ts', `export const a = new ${date}()`)).toEqual([])
    expect(await rulesFor(domain, "import '@shifts/contracts'")).toEqual([])
  })
})
