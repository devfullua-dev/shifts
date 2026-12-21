export interface Clock {
  now(): Date
}

export const systemClock: Clock = { now: () => new Date() }

export function fixedClock(instant: Date): Clock {
  return { now: () => new Date(instant.getTime()) }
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
