import { describe, expect, it } from 'vitest'
import { rulebook, shift } from '../test-data.js'
import { calculatePay, correctionAmount, type PayInput } from './calculate.js'
import type { WorkedInterval } from './pieces.js'

const worked = (...args: Parameters<typeof shift>): WorkedInterval => {
  const item = shift(...args)
  return { ...item, shiftId: item.id }
}

const pay = (intervals: WorkedInterval[], patch: Partial<PayInput> = {}) =>
  calculatePay({
    worked: intervals,
    rates: [{ position: 'barista', validFrom: '2026-01-01', perHour: 6000 }],
    holidays: new Set(),
    rules: rulebook,
    month: '2027-01',
    ...patch,
  })

const line = (category: string, minutes: number, amount: number) => ({ category, minutes, amount })
const holiday = new Set(['UA:2027-01-01'] as const)

describe('pay lines', () => {
  it('pays day time at the base rate', () => {
    expect(pay([worked('2027-01-04', '09:00', '17:00')])).toEqual([
      { pointId: 'podil', lines: [line('base', 480, 48000)] },
    ])
  })

  it('adds the night premium on top without counting the minutes twice', () => {
    expect(pay([worked('2027-01-04', '20:00', '02:00')])[0]?.lines).toEqual([
      line('base', 360, 36000),
      line('night', 240, 4800),
    ])
  })

  it('splits a holiday at local midnight', () => {
    const lines = pay([worked('2026-12-31', '20:00', '04:00')], { holidays: holiday })[0]?.lines
    expect(lines).toEqual([line('night', 240, 4800), line('holiday', 240, 48000)])
  })

  it('changes the rate from its date in the middle of a shift', () => {
    const rates = [
      { position: 'barista', validFrom: '2027-01-05', perHour: 12000 },
      { position: 'barista', validFrom: '2026-01-01', perHour: 6000 },
    ] as const
    const lines = pay([worked('2027-01-04', '20:00', '02:00')], { rates })[0]?.lines
    expect(lines).toEqual([line('base', 360, 48000), line('night', 240, 7200)])
  })

  it('rounds once per line, half away from zero', () => {
    const rates = [{ position: 'barista', validFrom: '2026-01-01', perHour: 30 }] as const
    const minutes = ['09:01', '09:01', '09:01'].map((to, index) =>
      worked(`2027-01-0${4 + index}`, '09:00', to),
    )
    // Three minutes are 1.5 kopecks in total; rounding each minute would give 3.
    expect(pay(minutes, { rates })[0]?.lines).toEqual([line('base', 3, 2)])
  })

  it('fails without a rate', () => {
    expect(() => pay([worked('2027-01-04', '09:00', '17:00')], { rates: [] })).toThrow('No rate')
  })
})

describe('overtime', () => {
  const days = (dates: string[], pointId = 'podil') =>
    dates.map((date) => worked(date, '08:00', '18:00', { pointId }))

  it('counts minutes above 40 hours across points where they were worked', () => {
    const result = pay([
      ...days(['2027-01-04', '2027-01-05', '2027-01-06']),
      ...days(['2027-01-07', '2027-01-08'], 'pechersk'),
    ])
    expect(result).toEqual([
      { pointId: 'pechersk', lines: [line('base', 600, 60000), line('overtime', 600, 90000)] },
      { pointId: 'podil', lines: [line('base', 1800, 180000)] },
    ])
  })

  it('remembers the week that began in the previous month', () => {
    const week = days(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-02'])
    expect(pay(week)[0]?.lines).toEqual([line('overtime', 600, 90000)])
  })

  it('takes the larger of holiday and overtime instead of adding them', () => {
    const week = days(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'])
    expect(pay(week, { holidays: holiday })[0]?.lines).toEqual([line('holiday', 600, 120000)])
  })
})

describe('corrections', () => {
  const lines = (amount: number) => [{ category: 'base' as const, minutes: 1, amount }]

  it('is the difference not yet corrected', () => {
    expect(correctionAmount(lines(1000), [], lines(800))).toBe(-200)
    expect(correctionAmount(lines(1000), [-200], lines(800))).toBe(0)
    expect(correctionAmount(lines(1000), [-200], lines(1100))).toBe(300)
  })
})

describe('limits of pay', () => {
  it('uses the newest rate that has started, for the position worked', () => {
    const rates = [
      { position: 'barista', validFrom: '2027-01-04', perHour: 9000 },
      { position: 'cashier', validFrom: '2027-01-01', perHour: 100 },
      { position: 'barista', validFrom: '2026-06-01', perHour: 6000 },
      { position: 'barista', validFrom: '2027-01-05', perHour: 12000 },
    ] as const
    const lines = pay([worked('2027-01-04', '09:00', '10:00')], { rates })[0]?.lines
    expect(lines).toEqual([line('base', 60, 9000)])
  })

  it('refuses amounts that cannot be counted exactly', () => {
    const rates = [{ position: 'barista', validFrom: '2026-01-01', perHour: 1e13 }] as const
    expect(() => pay([worked('2027-01-04', '09:00', '17:00')], { rates })).toThrow('too large')
  })

  it('leaves out the days of other months', () => {
    expect(pay([worked('2027-02-01', '09:00', '17:00'), worked('2026-12-31', '09:00', '17:00')]))
      .toEqual([])
  })
})
