import type { Rulebook } from '../rules.js'
import { availability, minorLimits, weekLimits } from './limit-checks.js'
import { factsOf, type Check, type Employee, type Shift, type Violation } from './model.js'
import { consecutiveDays, restAndOverlap } from './sequence-checks.js'
import { qualification, shiftLength } from './shift-checks.js'

const checks: Check[] = [
  shiftLength,
  qualification,
  restAndOverlap,
  consecutiveDays,
  weekLimits,
  minorLimits,
  availability,
]

const key = (item: Violation): string => `${item.shiftId}:${item.code}`

/**
 * The only place that decides whether an employee may hold a set of shifts. Assigning,
 * publishing, claiming, swapping, approving leave and filling a draft all ask it.
 */
export function checkSchedule(
  employee: Employee,
  shifts: readonly Shift[],
  rules: Rulebook,
): Violation[] {
  const input = { employee, shifts: shifts.map(factsOf), rules }
  const found = new Map(checks.flatMap((check) => check(input)).map((item) => [key(item), item]))
  return [...found.values()].sort((a, b) => key(a).localeCompare(key(b)))
}

/** What a change breaks that was not broken before it. */
export function newViolations(before: Violation[], after: Violation[]): Violation[] {
  const known = new Set(before.map(key))
  return after.filter((item) => !known.has(key(item)))
}
