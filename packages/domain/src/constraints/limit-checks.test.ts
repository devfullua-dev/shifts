import { describe, expect, it } from 'vitest'
import { employee, minutes, rulebook, shift } from '../test-data.js'
import { checkSchedule } from './check.js'
import type { Employee, Shift } from './model.js'

const codes = (shifts: Shift[], who: Employee = employee()): string[] => [
  ...new Set(checkSchedule(who, shifts, rulebook).map((item) => item.code)),
]

/** Monday 4 January 2027 onwards. */
const week = (lengths: string[]): Shift[] =>
  lengths.map((to, index) => shift(`2027-01-0${4 + index}`, '08:00', to))

describe('weekly limits', () => {
  const forty = week(['16:00', '16:00', '16:00', '16:00', '16:00'])

  it('needs a confirmation only above 40 hours', () => {
    expect(codes(forty)).toEqual([])
    const more = [...forty, shift('2027-01-09', '08:00', '12:00')]
    expect(codes(more)).toEqual(['overtime_unconfirmed'])
    expect(codes(more, employee({ overtimeWeeks: ['2027-01-04'] }))).toEqual([])
    expect(codes(more, employee({ overtimeWeeks: ['2027-01-11'] }))).toEqual([
      'overtime_unconfirmed',
    ])
  })

  it('forbids more than 48 hours even when confirmed', () => {
    const confirmed = employee({ overtimeWeeks: ['2027-01-04'] })
    expect(codes(week(Array<string>(6).fill('16:00')), confirmed)).toEqual([])
    expect(codes([...week(Array<string>(5).fill('16:00')), shift('2027-01-09', '08:00', '16:01')],
      confirmed)).toEqual(['week_limit'])
  })

  it('splits a Sunday night shift between the two weeks', () => {
    const sunday = shift('2027-01-10', '22:00', '06:00')
    // 32 h Tue–Fri, 6 h Saturday and 2 of the 8 Sunday night hours make exactly 40 h.
    const full = week(Array<string>(5).fill('16:00'))
    expect(codes([...full.slice(1), shift('2027-01-09', '08:00', '14:00'), sunday])).toEqual([])
  })
})

describe('employees under 18', () => {
  const minor = employee({ birthDate: '2009-06-15' })

  it.each([
    ['14:00', '22:00', []],
    ['14:00', '22:01', ['minor_day_limit', 'minor_night']],
    ['05:59', '12:00', ['minor_night']],
    ['06:00', '14:00', []],
    ['06:00', '14:01', ['minor_day_limit']],
  ])('%s–%s', (from, to, expected) => {
    expect(codes([shift('2027-01-04', from, to)], minor)).toEqual(expected)
  })

  it('stops applying on the eighteenth birthday', () => {
    expect(codes([shift('2027-06-14', '15:00', '23:00')], minor)).toEqual(['minor_night'])
    expect(codes([shift('2027-06-15', '15:00', '23:00')], minor)).toEqual([])
  })

  it('adds the shifts of one date together', () => {
    const two = [shift('2027-01-04', '06:00', '10:30'), shift('2027-01-04', '12:00', '16:30')]
    expect(codes(two, minor)).toContain('minor_day_limit')
  })
})

describe('availability', () => {
  const busyMondayNight = employee({
    unavailability: [{ weekday: 1, fromMinute: minutes('22:00'), toMinute: minutes('08:00') }],
  })

  it.each([
    ['2027-01-04', '14:00', '22:00', []],
    ['2027-01-04', '18:00', '23:00', ['unavailable_weekly']],
    ['2027-01-05', '07:00', '12:00', ['unavailable_weekly']],
    ['2027-01-05', '08:00', '12:00', []],
    ['2027-01-03', '18:00', '23:00', []],
  ])('weekly window wrapping midnight: %s %s–%s', (date, from, to, expected) => {
    expect(codes([shift(date, from, to)], busyMondayNight)).toEqual(expected)
  })

  it('blocks every shift touching approved time off', () => {
    const away = employee({ leaves: [{ from: '2027-01-05', to: '2027-01-06' }] })
    expect(codes([shift('2027-01-04', '20:00', '02:00')], away)).toEqual(['unavailable_leave'])
    expect(codes([shift('2027-01-07', '08:00', '12:00')], away)).toEqual([])
  })
})
