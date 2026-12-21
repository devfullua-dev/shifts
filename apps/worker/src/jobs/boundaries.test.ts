import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../../../', import.meta.url))

const sources = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', 'apps', 'packages'],
  { cwd: root, encoding: 'utf8' },
)
  .split('\n')
  .filter((file) => /\.(ts|tsx)$/.test(file))

const importing = (name: string): string[] => {
  const pattern = new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*'bullmq'`)
  return sources.filter((file) => pattern.test(readFileSync(`${root}${file}`, 'utf8')))
}

describe('BullMQ roles', () => {
  it('lets only the worker application run jobs', () => {
    const runners = importing('Worker')
    expect(runners.length).toBeGreaterThan(0)
    expect(runners.filter((file) => !file.startsWith('apps/worker/'))).toEqual([])
  })

  it('lets only api add jobs, apart from the stand-in of the worker tests', () => {
    const adders = importing('Queue').filter((file) => !file.startsWith('apps/api/'))
    expect(adders).toEqual(['apps/worker/src/testing/api-queue.ts'])
  })
})
