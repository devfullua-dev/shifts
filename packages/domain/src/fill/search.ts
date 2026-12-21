import { better, heldBy, scoreOf, type Assignment, type Problem, type Score } from './state.js'

/** A fixed amount of work, not of time, keeps the result identical on any machine. */
const nodeBudget = 4000

/** Depth-first branch and bound; its first descent is the greedy schedule. */
export function branchAndBound(problem: Problem): Assignment {
  const { slots, people, slotMinutes, refusal, deviationOf } = problem
  const assignment: Assignment = slots.map(() => -1)
  const worked = [...problem.baseMinutes]
  const held = people.map((): number[] => [])
  let best = [...assignment]
  let bestScore: Score = { unfilled: Number.MAX_SAFE_INTEGER, deviation: 0 }
  let nodes = 0

  const bound = (from: number, unfilled: number): Score => {
    const remaining = slotMinutes.slice(from).reduce((sum, value) => sum + value, 0)
    let excess = 0
    let shortfall = 0
    people.forEach((person, index) => {
      const difference = worked[index]! - person.employee.contractMinutes
      excess += Math.max(0, difference)
      shortfall += Math.max(0, -difference)
    })
    return { unfilled, deviation: excess + Math.max(0, shortfall - remaining) }
  }

  const visit = (slot: number, unfilled: number): void => {
    // The first descent always completes, so there is an answer however small the budget is.
    if (nodes >= nodeBudget && bestScore.unfilled !== Number.MAX_SAFE_INTEGER) return
    nodes += 1
    if (!better(bound(slot, unfilled), bestScore)) return
    if (slot === slots.length) {
      best = [...assignment]
      bestScore = bound(slot, unfilled)
      return
    }
    const minutes = slotMinutes[slot]!
    const change = (person: number): number =>
      deviationOf(person, worked[person]! + minutes) - deviationOf(person, worked[person]!)
    const candidates = people
      .map((_, person) => person)
      .filter((person) => refusal(person, held[person]!, slot).length === 0)
      .sort(
        (a, b) =>
          change(a) - change(b) ||
          worked[a]! -
            people[a]!.employee.contractMinutes -
            (worked[b]! - people[b]!.employee.contractMinutes) ||
          a - b,
      )
    for (const person of candidates) {
      assignment[slot] = person
      held[person]!.push(slot)
      worked[person]! += minutes
      visit(slot + 1, unfilled)
      worked[person]! -= minutes
      held[person]!.pop()
      assignment[slot] = -1
    }
    visit(slot + 1, unfilled + 1)
  }

  visit(0, 0)
  return best
}

/**
 * A better schedule reachable by giving one slot away, possibly passing its new holder's slot
 * on. Rules are asked only about moves that would improve the score.
 */
function betterNeighbour(problem: Problem, assignment: Assignment): Assignment | undefined {
  const score = scoreOf(problem, assignment)
  const gains = (next: Assignment): boolean => better(scoreOf(problem, next), score)
  const fits = (current: Assignment, person: number, slot: number): boolean =>
    problem.refusal(person, heldBy(current, person), slot).length === 0
  for (let slot = 0; slot < assignment.length; slot += 1) {
    for (let person = 0; person < problem.people.length; person += 1) {
      if (assignment[slot] === person) continue
      const moved = assignment.with(slot, -1)
      const direct = moved.with(slot, person)
      if (gains(direct) && fits(moved, person, slot)) return direct
      for (const other of heldBy(assignment, person)) {
        const freed = moved.with(other, -1)
        if (!fits(freed, person, slot)) continue
        const given = freed.with(slot, person)
        for (let next = 0; next < problem.people.length; next += 1) {
          const passed = given.with(other, next)
          if (next !== person && gains(passed) && fits(given, next, other)) return passed
        }
      }
    }
  }
  return undefined
}

export function improve(problem: Problem, start: Assignment): Assignment {
  let current = start
  for (let next = betterNeighbour(problem, current); next; ) {
    current = next
    next = betterNeighbour(problem, current)
  }
  return current
}
