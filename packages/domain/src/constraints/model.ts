import type { Country, LocalDate, Position, TimeZone, ViolationCode } from '@shifts/contracts'
import type { Rulebook } from '../rules.js'
import { localDate, splitByDay, type DaySegment, type Interval } from '../time.js'

export interface Shift extends Interval {
  id: string
  pointId: string
  country: Country
  zone: TimeZone
  position: Position
}

export interface Unavailability {
  /** 1 is Monday. An end that is not after the start runs into the next day. */
  weekday: number
  fromMinute: number
  toMinute: number
}

export interface Employee {
  id: string
  birthDate: LocalDate
  positions: readonly Position[]
  pointIds: readonly string[]
  contractMinutes: number
  unavailability: readonly Unavailability[]
  /** Approved time off, both dates included. */
  leaves: readonly { from: LocalDate; to: LocalDate }[]
  /** Mondays of the weeks for which a manager confirmed overtime. */
  overtimeWeeks: readonly LocalDate[]
}

export interface ShiftFacts {
  shift: Shift
  startDate: LocalDate
  days: DaySegment[]
}

export interface CheckInput {
  employee: Employee
  /** Every shift of the employee at all points, including neighbouring weeks. */
  shifts: readonly ShiftFacts[]
  rules: Rulebook
}

export interface Violation {
  code: ViolationCode
  shiftId: string
}

export type Check = (input: CheckInput) => Violation[]

const cache = new WeakMap<Shift, ShiftFacts>()

export function factsOf(shift: Shift): ShiftFacts {
  const known = cache.get(shift)
  if (known) return known
  const facts = {
    shift,
    startDate: localDate(shift.start, shift.zone),
    days: splitByDay(shift, shift.zone),
  }
  cache.set(shift, facts)
  return facts
}

export const violation = (code: ViolationCode, facts: ShiftFacts): Violation => ({
  code,
  shiftId: facts.shift.id,
})
