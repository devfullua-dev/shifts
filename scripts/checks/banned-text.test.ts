import { describe, expect, it } from 'vitest'
import { checkBannedText } from './banned-text.ts'

const join = (...parts: string[]): string => parts.join('')
const quoted = (code: string): string => `const fixture = "${code}"`

describe('banned text', () => {
  it.each([
    join('it.', 'only('),
    join('it.concurrent.', 'skip('),
    join('it.', 'skip.', 'each('),
    join('test', '.fixme('),
    join('const a: ', 'any'),
    join('value as ', 'any'),
    join('new ', 'Date()'),
    join('Date', '.now()'),
    join('process', '.env.PORT'),
    join('export ', 'default 1'),
    join('import { TZDate } fr', "om '@date-fns/tz'"),
    join('const q = s', 'ql`select 1`'),
    join('s', 'ql<number>`count(*)`'),
    join('s', "ql.raw('1')"),
    join('import { Redis } fr', "om 'ioredis'"),
  ])('is found even inside a string literal: %s', (code) => {
    expect(checkBannedText('apps/api/src/a.ts', quoted(code))).toHaveLength(1)
  })

  it.each([
    ['packages/db/src/clock.ts', join('new ', 'Date()')],
    ['apps/api/src/config.ts', join('process', '.env')],
    ['vitest.config.ts', join('export ', 'default {}')],
    ['apps/web/app/kiosk/[point]/page.tsx', join('export ', 'default Page')],
    ['packages/db/src/sql/lock.ts', join('s', 'ql`select 1`')],
    ['packages/db/src/redis/index.ts', join('import { Redis } fr', "om 'ioredis'")],
    ['docs/plan.md', join('new ', 'Date()')],
  ])('respects the documented exceptions in %s', (file, code) => {
    expect(checkBannedText(file, code)).toEqual([])
  })

  it('does not confuse ordinary code with the banned forms', () => {
    const code = 'expect.any(String); skipped.push(company); const many = anyOf'
    expect(checkBannedText('a.ts', code)).toEqual([])
  })
})
