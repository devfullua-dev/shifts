import type { Rule } from '@shifts/contracts'
import { describe, expect, it } from 'vitest'
import { checkSchedule } from '../constraints/check.js'
import { createRulebook } from '../rules.js'
import { testRules } from '../test-rules.js'
import { employee, rulebook, shift } from '../test-data.js'
import { minute } from '../time.js'
import { calculatePay } from './calculate.js'
import { deductBreak } from './unpaid-break.js'

const from = '2027-03-01'
const added: Rule[] = [
  { kind: 'break_minutes', country: null, validFrom: from, value: 30 },
  { kind: 'overtime_day_minutes', country: 'PL', validFrom: from, value: 480 },
  { kind: 'min_rest_minutes', country: 'PL', validFrom: from, value: 720 },
]
const rules = createRulebook([...testRules, ...added])
const warsaw = { zone: 'Europe/Warsaw' as const, pointId: 'mokotow' }

const lengths = (parts: { start: number; end: number }[]) =>
  parts.map((part) => (part.end - part.start) / minute)

describe('unpaid break', () => {
  const cut = (date: string, to: string, book = rules) => {
    const item = shift(date, '08:00', to)
    return deductBreak(item, item, book)
  }

  it('takes half an hour from a shift longer than six hours', () => {
    const { parts, automatic } = cut(from, '16:00')
    expect([lengths(parts), automatic]).toEqual([[225, 225], true])
  })

  it('leaves a shift of exactly six hours and any shift before the date alone', () => {
    expect(lengths(cut(from, '14:00').parts)).toEqual([360])
    expect(lengths(cut('2027-02-28', '16:00').parts)).toEqual([480])
    expect(lengths(cut(from, '16:00', rulebook).parts)).toEqual([480])
  })

  it('takes the break from the marked moment', () => {
    const item = shift(from, '08:00', '16:00')
    const { parts, automatic } = deductBreak(item, item, rules, item.start + 60 * minute)
    expect([lengths(parts), automatic]).toEqual([[60, 390], false])
  })

  it('takes the whole break when it is marked just before leaving', () => {
    const item = shift(from, '08:00', '16:00')
    expect(lengths(deductBreak(item, item, rules, item.end - 5 * minute).parts)).toEqual([450])
  })

  it('follows the start date of a shift that crosses into March', () => {
    const item = shift('2027-02-28', '20:00', '04:00')
    expect(lengths(deductBreak(item, item, rules).parts)).toEqual([480])
  })
})

describe('Warsaw from March', () => {
  const rest = (first: string, second: string) =>
    checkSchedule(
      employee({ pointIds: ['mokotow'] }),
      [shift(first, '12:00', '20:00', warsaw), shift(second, '07:30', '15:30', warsaw)],
      rules,
    ).map((item) => item.code)

  it('needs twelve hours of rest only for a later shift from the date', () => {
    expect(rest('2027-02-27', '2027-02-28')).toEqual([])
    expect(rest('2027-02-28', from)).toEqual(['rest', 'rest'])
  })

  const linesOf = (dates: string[], month: string) => {
    const worked = dates.map((date) => {
      const item = shift(date, '08:00', '18:00', warsaw)
      return { ...item, shiftId: item.id }
    })
    const perHour = [{ position: 'barista' as const, validFrom: '2020-01-01', perHour: 6000 }]
    const pay = calculatePay({ worked, rates: perHour, holidays: new Set(), rules, month })
    return pay[0]!.lines.map((line) => [line.category, line.minutes])
  }

  it('counts daily overtime from the date and not before it', () => {
    expect(linesOf(['2027-02-26'], '2027-02')).toEqual([['base', 600]])
    expect(linesOf([from], '2027-03')).toEqual([['base', 480], ['overtime', 120]])
  })

  it('counts a minute over both thresholds once', () => {
    const week = ['01', '02', '03', '04', '05'].map((day) => `2027-03-${day}`)
    // Five days of 10 hours: 2 daily hours each, and the whole fifth day is past 40 hours.
    expect(linesOf(week, '2027-03')).toEqual([['base', 1920], ['overtime', 1080]])
  })
})
