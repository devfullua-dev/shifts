import type { LocalDate, ViolationCode } from '@shifts/contracts'
import type { Shift } from '../constraints/model.js'
import type { Rulebook } from '../rules.js'
import { branchAndBound, improve } from './search.js'
import { createProblem, heldBy, scoreOf, type Candidate, type Score } from './state.js'

export interface FillInput {
  weekStart: LocalDate
  places: readonly Shift[]
  candidates: readonly Candidate[]
  rules: Rulebook
}

export interface FillResult {
  assignments: { shiftId: string; employeeId: string }[]
  /** For each place left empty: who was refused it and by which rules. */
  unfilled: { shiftId: string; refusals: { employeeId: string; codes: ViolationCode[] }[] }[]
  score: Score
}

export function fillDraft({ weekStart, places, candidates, rules }: FillInput): FillResult {
  const problem = createProblem(places, candidates, weekStart, rules)
  const assignment = improve(problem, branchAndBound(problem))
  const result: FillResult = {
    assignments: [],
    unfilled: [],
    score: scoreOf(problem, assignment),
  }
  problem.slots.forEach((slot, index) => {
    const holder = assignment[index]!
    if (holder >= 0) {
      const { employee } = problem.people[holder]!
      result.assignments.push({ shiftId: slot.id, employeeId: employee.id })
      return
    }
    const refusals = problem.people.map(({ employee }, person) => ({
      employeeId: employee.id,
      codes: problem.refusal(person, heldBy(assignment, person), index),
    }))
    result.unfilled.push({ shiftId: slot.id, refusals })
  })
  return result
}
