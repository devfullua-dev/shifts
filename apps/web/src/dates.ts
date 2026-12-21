const dayMs = 86_400_000

const utcDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' })

/** Calendar arithmetic on local dates, independent of any time zone. */
export const addDays = (date: string, days: number): string =>
  utcDay.format(Date.parse(date) + days * dayMs)

/** Monday of the week of the date; day 0 of the Unix epoch was a Thursday. */
export const weekStartOf = (date: string): string =>
  addDays(date, -((((Date.parse(date) / dayMs + 3) % 7) + 7) % 7))

export const monthOf = (date: string): string => date.slice(0, 7)

export const formatDay = (date: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(Date.parse(date))

export const formatInstant = (instant: string, locale: string, timeZone: string): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(Date.parse(instant))
