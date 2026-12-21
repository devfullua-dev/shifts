import type { Shift } from './constraints/model.js'
import type { Rulebook } from './rules.js'
import { localDate, minute, type Instant, type Interval } from './time.js'

/** Moments that drive the timesheet and swaps of one shift. */
export function shiftDeadlines(shift: Shift, rules: Rulebook) {
  const date = localDate(shift.start, shift.zone)
  const after = (instant: Instant, kind: Parameters<Rulebook['value']>[0]): Instant =>
    instant + rules.value(kind, shift.country, date) * minute
  const before = (instant: Instant, kind: Parameters<Rulebook['value']>[0]): Instant =>
    instant - rules.value(kind, shift.country, date) * minute
  return {
    punchInFrom: before(shift.start, 'early_punch_minutes'),
    lateAfter: after(shift.start, 'late_grace_minutes'),
    noShowAt: after(shift.start, 'no_show_minutes'),
    autoOutAt: after(shift.end, 'auto_out_minutes'),
    swapExpiresAt: before(shift.start, 'swap_expiry_minutes'),
  }
}

const wholeMinute = (instant: Instant): Instant => Math.floor(instant / minute) * minute

/**
 * Paid time in whole minutes from punch-in to punch-out. An early punch-in counts from the
 * shift start unless the manager approved the early start. Without both punches nothing is paid.
 */
export function paidInterval(
  shift: Shift,
  punches: { in?: Instant; out?: Instant; earlyApproved: boolean },
): Interval | undefined {
  if (punches.in === undefined || punches.out === undefined) return undefined
  const punchedIn = wholeMinute(punches.in)
  const start = punches.earlyApproved ? punchedIn : Math.max(punchedIn, shift.start)
  const end = wholeMinute(punches.out)
  return end > start ? { start, end } : undefined
}
