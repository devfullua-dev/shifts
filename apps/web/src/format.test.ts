import { describe, expect, it } from 'vitest'
import { formatMinutes, formatMoney } from './format'

describe('formatting', () => {
  it('prints money from kopecks without rounding', () => {
    expect(formatMoney(5, 'UAH')).toBe('0,05 UAH')
    expect(formatMoney(123456789, 'PLN')).toBe('1 234 567,89 PLN')
    expect(formatMoney(-12050, 'UAH')).toBe('−120,50 UAH')
  })

  it('prints minutes as hours and minutes', () => {
    expect(formatMinutes(0)).toBe('0:00')
    expect(formatMinutes(2885)).toBe('48:05')
  })
})
