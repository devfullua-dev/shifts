import { describe, expect, it } from 'vitest'
import { addDays, monthOf, weekStartOf } from './dates'

describe('local calendar', () => {
  it('adds days across a month, a year and the night the clocks change', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  it('finds the Monday of any day of the week', () => {
    expect(weekStartOf('2026-12-21')).toBe('2026-12-21')
    expect(weekStartOf('2026-12-27')).toBe('2026-12-21')
    expect(weekStartOf('1969-12-31')).toBe('1969-12-29')
    expect(monthOf('2026-12-27')).toBe('2026-12')
  })
})
