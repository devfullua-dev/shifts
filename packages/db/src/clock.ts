export interface Clock {
  now(): Date
}

export const systemClock: Clock = { now: () => new Date() }

/** System time moved by a fixed amount, for end-to-end tests that need another moment. */
export const offsetClock = (offsetMs: number): Clock => ({
  now: () => new Date(Date.now() + offsetMs),
})

/** A date, milliseconds since the Unix epoch or an ISO text with an offset. */
export function fixedClock(instant: Date | number | string): Clock {
  const time = new Date(instant).getTime()
  if (Number.isNaN(time)) throw new RangeError(`Not an instant: ${String(instant)}`)
  return { now: () => new Date(time) }
}

/** Text form of an instant for `timestamptz`; instants are milliseconds since the Unix epoch. */
export const toDbTimestamp = (instant: number): string => new Date(instant).toISOString()

/** Parses what PostgreSQL returns, such as `2026-12-21 10:00:00.5+02`. */
export function fromDbTimestamp(value: string): number {
  const iso = value.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')
  const instant = Date.parse(iso)
  if (Number.isNaN(instant)) throw new RangeError(`Not a timestamp: ${value}`)
  return instant
}
