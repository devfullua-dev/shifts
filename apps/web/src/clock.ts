/**
 * The only place of the web that reads the time (ADR 0009). It is the web server's clock and
 * only chooses what to show first; every decision about time is made by the API.
 */
export const todayIn = (timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())

/** Part of a cache key: an entry is never served for longer than one window. */
export const timeWindow = (milliseconds: number): number => Math.floor(Date.now() / milliseconds)
