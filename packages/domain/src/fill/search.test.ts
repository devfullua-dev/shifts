import { describe, expect, it } from 'vitest'
import { employee, rulebook, shift } from '../test-data.js'
import { branchAndBound, improve } from './search.js'
import { better, createProblem, scoreOf, type Assignment, type Problem } from './state.js'

const week = '2027-01-04'

/** A small linear generator: the same instances on every run, unlike random ones. */
function numbers(seed: number): (limit: number) => number {
  let state = seed
  return (limit) => {
    state = (state * 48271) % 2147483647
    return state % limit
  }
}

function instance(seed: number): Problem {
  const next = numbers(seed)
  const places = Array.from({ length: 2 + next(4) }, (_, index) => {
    const from = 7 + next(3) * 4
    const to = from + 4 + next(3) * 2
    return shift(`2027-01-0${4 + next(3)}`, `${from}:00`, `${to % 24}:00`, {
      id: `s${index}`,
      position: next(4) === 0 ? 'cashier' : 'barista',
    })
  })
  const people = Array.from({ length: 1 + next(3) }, (_, index) => ({
    employee: employee({
      id: `e${index}`,
      contractMinutes: next(5) * 240,
      positions: next(3) === 0 ? ['barista', 'cashier'] : ['barista'],
    }),
    shifts: [],
  }))
  return createProblem(places, people, week, rulebook)
}

/** Every valid schedule, checked with the same rules. */
function optimum(problem: Problem) {
  let best = { unfilled: Number.MAX_SAFE_INTEGER, deviation: 0 }
  const visit = (assignment: Assignment): void => {
    const slot = assignment.length
    if (slot === problem.slots.length) {
      const score = scoreOf(problem, assignment)
      if (better(score, best)) best = score
      return
    }
    visit([...assignment, -1])
    problem.people.forEach((_, person) => {
      const held = assignment.flatMap((holder, index) => (holder === person ? [index] : []))
      if (problem.refusal(person, held, slot).length === 0) visit([...assignment, person])
    })
  }
  visit([])
  return best
}

const seeds = Array.from({ length: 60 }, (_, index) => index + 1)
const empty = (problem: Problem): Assignment => problem.slots.map(() => -1)

describe('search', () => {
  it.each(seeds)('finds the optimum of the small instance %i', (seed) => {
    const problem = instance(seed)
    expect(scoreOf(problem, branchAndBound(problem))).toEqual(optimum(problem))
  })

  it.each(seeds.slice(0, 30))('improves an empty schedule of instance %i validly', (seed) => {
    const problem = instance(seed)
    const result = improve(problem, empty(problem))
    result.forEach((person, slot) => {
      if (person < 0) return
      const others = result.flatMap((holder, index) =>
        holder === person && index !== slot ? [index] : [],
      )
      expect(problem.refusal(person, others, slot)).toEqual([])
    })
    // No empty place may remain that somebody could simply take.
    result.forEach((person, slot) => {
      if (person >= 0) return
      problem.people.forEach((_, candidate) => {
        const held = result.flatMap((holder, index) => (holder === candidate ? [index] : []))
        const direct = result.with(slot, candidate)
        const valid = problem.refusal(candidate, held, slot).length === 0
        expect(valid && better(scoreOf(problem, direct), scoreOf(problem, result))).toBe(false)
      })
    })
  })

  const pair = (positions: ('barista' | 'cashier')[][], contracts: number[]): Problem =>
    createProblem(
      [
        shift('2027-01-04', '07:00', '15:00', { id: 'bar' }),
        shift('2027-01-04', '07:00', '15:00', { id: 'till', position: 'cashier' }),
      ],
      positions.map((list, index) => ({
        employee: employee({ id: `e${index}`, positions: list, contractMinutes: contracts[index]! }),
        shifts: [],
      })),
      week,
      rulebook,
    )

  it('passes a held place on so that its holder can take an empty one', () => {
    const problem = pair([['barista', 'cashier'], ['barista']], [480, 480])
    // The first person holds the bar place, so nobody can take the till directly.
    expect(improve(problem, [0, -1])).toEqual([1, 0])
  })

  it('moves a place to the person whose contract it serves better', () => {
    const problem = pair([['barista', 'cashier'], ['barista', 'cashier']], [0, 480])
    expect(improve(problem, [0, -1])).toEqual([1, 0])
    expect(improve(problem, [1, -1])).toEqual([1, 0])
  })

  it('prefers the person furthest below contract and then the first by id', () => {
    const everyone = [['barista'], ['barista'], ['barista']] as const
    const problem = createProblem(
      [shift('2027-01-04', '07:00', '15:00', { id: 'bar' })],
      [960, 2400, 2400].map((contractMinutes, index) => ({
        employee: employee({ id: `e${index}`, positions: everyone[index]!, contractMinutes }),
        shifts: [],
      })),
      week,
      rulebook,
    )
    expect(branchAndBound(problem)).toEqual([1])
  })

  it('gives a place to the first of equal candidates, whatever order they arrive in', () => {
    const people = ['e2', 'e0', 'e1'].map((id) => ({ employee: employee({ id }), shifts: [] }))
    const problem = createProblem(
      [shift('2027-01-04', '07:00', '15:00', { id: 'bar' })],
      people,
      week,
      rulebook,
    )
    expect(branchAndBound(problem)).toEqual([0])
    expect(problem.people[0]!.employee.id).toBe('e0')
  })

  it('takes places in the order of their start and then of their id', () => {
    const places = [
      shift('2027-01-05', '07:00', '15:00', { id: 'later' }),
      shift('2027-01-04', '07:00', '15:00', { id: 'b' }),
      shift('2027-01-04', '07:00', '15:00', { id: 'a' }),
    ]
    const problem = createProblem(places, [], week, rulebook)
    expect(problem.slots.map((slot) => slot.id)).toEqual(['a', 'b', 'later'])
  })

  it('counts only the minutes of the planned week', () => {
    const problem = createProblem(
      [shift('2027-01-10', '20:00', '04:00', { id: 'night' })],
      [{ employee: employee({ contractMinutes: 240 }), shifts: [shift('2027-01-12', '08:00', '12:00')] }],
      week,
      rulebook,
    )
    expect(problem.slotMinutes).toEqual([240])
    expect(problem.baseMinutes).toEqual([0])
    expect(scoreOf(problem, [-1])).toEqual({ unfilled: 1, deviation: 240 })
    expect(scoreOf(problem, [0])).toEqual({ unfilled: 0, deviation: 0 })
  })
})
