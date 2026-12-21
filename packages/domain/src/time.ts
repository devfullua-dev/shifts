import { localDateSchema, type LocalDate, type TimeZone } from '@shifts/contracts'
import { TZDate, tzOffset } from '@date-fns/tz'
import { addDays as addCalendarDays, format, getDaysInMonth, getISODay } from 'date-fns'

/** Milliseconds since the Unix epoch. */
export type Instant = number

export const minute = 60_000
const day = 24 * 60 * minute

export interface Interval {
  start: Instant
  end: Instant
}

export interface DaySegment extends Interval {
  date: LocalDate
}

const calendar = (date: LocalDate): TZDate => {
  const [year, month, dayOfMonth] = localDateSchema.parse(date).split('-').map(Number)
  return new TZDate(Date.UTC(year!, month! - 1, dayOfMonth), 'UTC')
}

/** The rules are checked thousands of times over the same few dates of a schedule. */
function remember<T>(compute: (key: string) => T): (key: string) => T {
  const known = new Map<string, T>()
  return (key) => {
    let value = known.get(key)
    if (value === undefined) {
      value = compute(key)
      if (known.size >= 10_000) known.clear()
      known.set(key, value)
    }
    return value
  }
}

const shifted = remember((key) => {
  const [date = '', days] = key.split('|')
  return format(addCalendarDays(calendar(date), Number(days)), 'yyyy-MM-dd')
})

export const addDays = (date: LocalDate, days: number): LocalDate => shifted(`${date}|${days}`)

/** 1 is Monday, 7 is Sunday. */
export const weekday: (date: LocalDate) => number = remember((date) => getISODay(calendar(date)))

export const weekStart = (date: LocalDate): LocalDate => addDays(date, 1 - weekday(date))

export const localDate = (instant: Instant, zone: TimeZone): LocalDate =>
  format(new TZDate(instant, zone), 'yyyy-MM-dd')

export function localMinute(instant: Instant, zone: TimeZone): number {
  const local = new TZDate(instant, zone)
  return local.getHours() * 60 + local.getMinutes()
}

const offsetAt = (instant: Instant, zone: TimeZone): number =>
  tzOffset(zone, new TZDate(instant, 'UTC')) * minute

/**
 * Converts a wall-clock time of the zone. A time skipped by the spring transition is an error;
 * a time repeated by the autumn transition means its first occurrence.
 */
export function toInstant(date: LocalDate, minuteOfDay: number, zone: TimeZone): Instant {
  const { matches } = resolve(date, minuteOfDay, zone)
  if (matches.length === 0) {
    throw new RangeError(`Local time ${date} ${minuteOfDay} does not exist in ${zone}`)
  }
  return Math.min(...matches)
}

/** Edge of a daily window: a skipped time moves forward instead of failing. */
function boundary(date: LocalDate, minuteOfDay: number, zone: TimeZone): Instant {
  const { matches, skipped } = resolve(date, minuteOfDay, zone)
  return matches.length > 0 ? Math.min(...matches) : skipped
}

function resolve(date: LocalDate, minuteOfDay: number, zone: TimeZone) {
  if (!Number.isInteger(minuteOfDay) || minuteOfDay < 0 || minuteOfDay >= 24 * 60) {
    throw new RangeError(`Invalid minute of day: ${minuteOfDay}`)
  }
  const wall = calendar(date).getTime() + minuteOfDay * minute
  const matches = [wall - day, wall + day]
    .map((probe) => wall - offsetAt(probe, zone))
    .filter((instant) => instant + offsetAt(instant, zone) === wall)
  return { matches, skipped: wall - offsetAt(wall - day, zone) }
}

/** A local interval; an end that is not after the start belongs to the next day. */
export function localInterval(
  date: LocalDate,
  startMinute: number,
  endMinute: number,
  zone: TimeZone,
): Interval {
  const endDate = endMinute > startMinute ? date : addDays(date, 1)
  return { start: toInstant(date, startMinute, zone), end: toInstant(endDate, endMinute, zone) }
}

/**
 * A repeating local interval such as a demand template. Unlike a time somebody typed, it must
 * exist every week, so an edge skipped by the spring transition moves forward.
 */
export function recurringInterval(
  date: LocalDate,
  startMinute: number,
  endMinute: number,
  zone: TimeZone,
): Interval {
  const endDate = endMinute > startMinute ? date : addDays(date, 1)
  return { start: boundary(date, startMinute, zone), end: boundary(endDate, endMinute, zone) }
}

export const dayStart = (date: LocalDate, zone: TimeZone): Instant => toInstant(date, 0, zone)

/** Cuts an interval at every local midnight of the zone. */
export function splitByDay({ start, end }: Interval, zone: TimeZone): DaySegment[] {
  const segments: DaySegment[] = []
  for (let cursor = start; cursor < end; ) {
    const date = localDate(cursor, zone)
    const next = Math.min(dayStart(addDays(date, 1), zone), end)
    segments.push({ date, start: cursor, end: next })
    cursor = next
  }
  return segments
}

/**
 * The parts of a local day covered by a daily window such as 22:00–06:00. A window whose end is
 * not after its start wraps midnight, so one day holds its morning tail and its evening head.
 */
export function windowOnDay(
  date: LocalDate,
  zone: TimeZone,
  fromMinute: number,
  toMinute: number,
): Interval[] {
  const at = (value: number): Instant =>
    value >= 24 * 60 ? dayStart(addDays(date, 1), zone) : boundary(date, value, zone)
  if (fromMinute < toMinute) return [{ start: at(fromMinute), end: at(toMinute) }]
  return [
    { start: at(0), end: at(toMinute) },
    { start: at(fromMinute), end: at(24 * 60) },
  ].filter((part) => part.start < part.end)
}

export const overlap = (a: Interval, b: Interval): Instant =>
  Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start))

/** First and last local date of a `YYYY-MM` month. */
export function monthDates(month: string): { first: LocalDate; last: LocalDate } {
  const first = localDateSchema.parse(`${month}-01`)
  return { first, last: `${month}-${getDaysInMonth(calendar(first))}` }
}
