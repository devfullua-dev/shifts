import type { Rule } from '@shifts/contracts'
import { describe, expect, it } from 'vitest'
import { createRulebook } from './rules.js'
import { testRules } from './test-rules.js'

const rest = (value: number, validFrom: string, country: 'PL' | null = null): Rule => ({
  kind: 'min_rest_minutes',
  country,
  validFrom,
  value,
})

describe('rulebook', () => {
  const book = createRulebook([
    rest(700, '2028-01-01'),
    rest(720, '2027-03-01', 'PL'),
    rest(660, '2026-01-01'),
  ])

  it('applies a country rule from its date and keeps the common one before and elsewhere', () => {
    expect(book.value('min_rest_minutes', 'PL', '2027-02-28')).toBe(660)
    expect(book.value('min_rest_minutes', 'PL', '2027-03-01')).toBe(720)
    expect(book.value('min_rest_minutes', 'UA', '2027-03-01')).toBe(660)
  })

  it('prefers the country rule over a newer common one', () => {
    expect(book.value('min_rest_minutes', 'PL', '2028-06-01')).toBe(720)
    expect(book.value('min_rest_minutes', 'UA', '2028-06-01')).toBe(700)
  })

  it('has no silent default', () => {
    expect(() => book.value('min_rest_minutes', 'UA', '2025-12-31')).toThrow('No rule')
    expect(() => book.value('adult_age', 'UA', '2027-01-01')).toThrow('No rule')
  })

  it('rejects two values from one date and malformed rows', () => {
    expect(() => createRulebook([rest(1, '2027-01-01'), rest(2, '2027-01-01')])).toThrow('Two')
    expect(() => createRulebook([rest(1.5, '2027-01-01')])).toThrow()
  })

  it('has a test value for every kind the domain knows', () => {
    const complete = createRulebook(testRules)
    for (const { kind, value } of testRules) {
      expect(complete.value(kind, 'UA', '2027-01-01')).toBe(value)
    }
  })
})
