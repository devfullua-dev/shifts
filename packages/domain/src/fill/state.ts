import type { LocalDate, ViolationCode } from '@shifts/contracts'
import { checkSchedule, newViolations } from '../constraints/check.js'
import { factsOf, type Employee, type Shift, type Violation } from '../constraints/model.js'
import type { Rulebook } from '../rules.js'
import { minute, weekStart } from '../time.js'

export interface Candidate {
  employee: Employee
  /** Shifts the employee already holds, at any point. */
  shifts: readonly Shift[]
}

export interface Score {
  unfilled: number
  /** Sum over employees of |worked − contracted| minutes in the week. */
  deviation: number
}

export const better = (a: Score, b: Score): boolean =>
  a.unfilled < b.unfilled || (a.unfilled === b.unfilled && a.deviation < b.deviation)

const byId = (a: { id: string }, b: { id: string }): number => a.id.localeCompare(b.id)

/** Canonical view of the input, so that the order in which it arrives cannot matter. */
export function createProblem(
  places: readonly Shift[],
  candidates: readonly Candidate[],
  week: LocalDate,
  rules: Rulebook,
) {
  const slots = [...places].sort((a, b) => a.start - b.start || byId(a, b))
  const people = [...candidates].sort((a, b) => byId(a.employee, b.employee))
  const minutesInWeek = (shift: Shift): number =>
    factsOf(shift)
      .days.filter((segment) => weekStart(segment.date) === week)
      .reduce((sum, segment) => sum + (segment.end - segment.start) / minute, 0)
  const slotMinutes = slots.map(minutesInWeek)
  const baseMinutes = people.map((person) =>
    person.shifts.reduce((sum, shift) => sum + minutesInWeek(shift), 0),
  )
  const cache = new Map<string, ViolationCode[]>()
  const holdings = new Map<string, { shifts: Shift[]; broken: Violation[] }>()

  function holding(person: number, held: string) {
    const key = `${person}|${held}`
    const known = holdings.get(key)
    if (known) return known
    const { employee, shifts } = people[person]!
    const current = [...shifts, ...held.split(',').filter(Boolean).map((i) => slots[Number(i)]!)]
    const result = { shifts: current, broken: checkSchedule(employee, current, rules) }
    holdings.set(key, result)
    return result
  }

  /** Rules that would newly be broken by giving the slot to the person who holds `held`. */
  function refusal(person: number, held: readonly number[], slot: number): ViolationCode[] {
    const sorted = [...held].sort((a, b) => a - b).join(',')
    const key = `${person}|${sorted}|${slot}`
    const known = cache.get(key)
    if (known) return known
    const before = holding(person, sorted)
    const after = checkSchedule(people[person]!.employee, [...before.shifts, slots[slot]!], rules)
    const broken = newViolations(before.broken, after)
    const codes = [...new Set(broken.map((item) => item.code))].sort()
    cache.set(key, codes)
    return codes
  }

  const deviationOf = (person: number, worked: number): number =>
    Math.abs(worked - people[person]!.employee.contractMinutes)

  return { slots, people, slotMinutes, baseMinutes, refusal, deviationOf }
}

export type Problem = ReturnType<typeof createProblem>

/** Holder of each slot: an index into `people`, or -1 while it is empty. */
export type Assignment = number[]

export const heldBy = (assignment: Assignment, person: number): number[] =>
  assignment.flatMap((holder, slot) => (holder === person ? [slot] : []))

export function scoreOf(problem: Problem, assignment: Assignment): Score {
  return {
    unfilled: assignment.filter((holder) => holder < 0).length,
    deviation: problem.people.reduce((sum, _, person) => {
      const added = heldBy(assignment, person).reduce(
        (total, slot) => total + problem.slotMinutes[slot]!,
        0,
      )
      return sum + problem.deviationOf(person, problem.baseMinutes[person]! + added)
    }, 0),
  }
}
