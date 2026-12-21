import type { Rulebook } from '../rules.js'
import { localDate, minute, type Instant, type Interval } from '../time.js'
import type { Shift } from '../constraints/model.js'

export interface PaidTime {
  parts: Interval[]
  /** The break was taken off without anybody having marked it. */
  automatic: boolean
}

/**
 * Takes the unpaid break of a long shift out of its paid interval. The rule of the local date on
 * which the shift starts applies. It always has the length of the rule: from the marked moment,
 * or from the middle of the paid time in whole minutes when nobody marked it.
 */
export function deductBreak(
  shift: Shift,
  paid: Interval,
  rules: Rulebook,
  markedAt?: Instant,
): PaidTime {
  const date = localDate(shift.start, shift.zone)
  const length = (shift.end - shift.start) / minute
  const unpaid = rules.value('break_minutes', shift.country, date) * minute
  if (unpaid === 0 || length <= rules.value('break_after_minutes', shift.country, date)) {
    return { parts: [paid], automatic: false }
  }
  const spare = Math.max(0, paid.end - paid.start - unpaid)
  const middle = paid.start + Math.floor(spare / 2 / minute) * minute
  // A mark near the end of the work still costs the whole break.
  const start = Math.max(paid.start, Math.min(markedAt ?? middle, paid.end - unpaid))
  const end = start + unpaid
  const parts = [
    { start: paid.start, end: Math.min(start, paid.end) },
    { start: Math.max(end, paid.start), end: paid.end },
  ].filter((part) => part.start < part.end)
  return { parts, automatic: markedAt === undefined }
}
