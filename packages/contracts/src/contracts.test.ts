import { describe, expect, it } from 'vitest'
import { localDateSchema } from './common.js'
import { ruleSchema } from './rules.js'

describe('contracts', () => {
  it.each(['2027-02-29', '2027-13-01', '2027-1-5', '', '2027-03-01T00:00:00Z'])(
    'rejects the date "%s"',
    (value) => {
      expect(localDateSchema.safeParse(value).success).toBe(false)
    },
  )

  it('accepts a leap day and rejects fractional or negative rule values', () => {
    expect(localDateSchema.parse('2028-02-29')).toBe('2028-02-29')
    const rule = { kind: 'min_rest_minutes', country: null, validFrom: '2026-01-01' }
    expect(ruleSchema.safeParse({ ...rule, value: 660 }).success).toBe(true)
    expect(ruleSchema.safeParse({ ...rule, value: 1.5 }).success).toBe(false)
    expect(ruleSchema.safeParse({ ...rule, value: -1 }).success).toBe(false)
  })
})
