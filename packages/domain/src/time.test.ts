import { TZDate } from '@date-fns/tz'
import { describe, expect, it } from 'vitest'
import {
  addDays, localDate, localMinute, minute, monthDates, splitByDay, toInstant, weekday, weekStart,
  windowOnDay,
} from './time.js'

const at = (iso: string): number => Date.parse(iso)
const hours = (value: number): number => value / (60 * minute)

/** Days of a year on which the zone offset changes, found rather than hard-coded. */
function transitions(zone: 'Europe/Kyiv' | 'Europe/Warsaw'): { date: string; shift: number }[] {
  const found = []
  for (let date = '2027-01-01'; date < '2028-01-01'; date = addDays(date, 1)) {
    const offset = (value: string): number => -new TZDate(at(value), zone).getTimezoneOffset()
    const shift = offset(`${addDays(date, 1)}T00:00:00Z`) - offset(`${date}T00:00:00Z`)
    if (shift !== 0) found.push({ date, shift })
  }
  return found
}

describe('calendar', () => {
  it('moves across months and finds the Monday of a week', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(weekday('2027-03-01')).toBe(1)
    expect(weekStart('2027-03-07')).toBe('2027-03-01')
    expect(monthDates('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29' })
  })

  it('rejects dates and minutes that do not exist', () => {
    expect(() => addDays('2027-02-29', 1)).toThrow()
    expect(() => toInstant('2027-01-01', 1440, 'Europe/Kyiv')).toThrow(RangeError)
    expect(() => toInstant('2027-01-01', 1.5, 'Europe/Kyiv')).toThrow(RangeError)
  })
})

describe('zones', () => {
  it('converts wall-clock time of each point', () => {
    expect(toInstant('2027-01-10', 420, 'Europe/Kyiv')).toBe(at('2027-01-10T05:00:00Z'))
    expect(toInstant('2027-01-10', 420, 'Europe/Warsaw')).toBe(at('2027-01-10T06:00:00Z'))
    expect(localDate(at('2027-01-10T23:30:00Z'), 'Europe/Kyiv')).toBe('2027-01-11')
    expect(localMinute(at('2027-01-10T23:30:00Z'), 'Europe/Kyiv')).toBe(90)
  })

  it.each(['Europe/Kyiv', 'Europe/Warsaw'] as const)('handles both transitions in %s', (zone) => {
    const found = transitions(zone)
    expect(found.map((item) => item.shift).sort()).toEqual([-60, 60])
    for (const { date, shift } of found) {
      const night = { start: toInstant(date, 0, zone), end: toInstant(addDays(date, 1), 0, zone) }
      expect(hours(night.end - night.start)).toBe(24 - shift / 60)
      const [morning] = windowOnDay(date, zone, 22 * 60, 6 * 60)
      expect(hours(morning!.end - morning!.start)).toBe(6 - shift / 60)
    }
  })

  it('rejects a skipped time and takes the first of a repeated one', () => {
    expect(() => toInstant('2027-03-28', 210, 'Europe/Kyiv')).toThrow('does not exist')
    expect(toInstant('2027-10-31', 210, 'Europe/Kyiv')).toBe(at('2027-10-31T00:30:00Z'))
  })

  it('cuts an overnight interval at local midnight', () => {
    const start = toInstant('2027-01-31', 1320, 'Europe/Kyiv')
    const end = toInstant('2027-02-01', 360, 'Europe/Kyiv')
    const segments = splitByDay({ start, end }, 'Europe/Kyiv')
    expect(segments.map((item) => [item.date, hours(item.end - item.start)])).toEqual([
      ['2027-01-31', 2],
      ['2027-02-01', 6],
    ])
  })

  it('returns a daytime window as one part', () => {
    expect(windowOnDay('2027-01-10', 'Europe/Kyiv', 540, 600)).toHaveLength(1)
  })
})
