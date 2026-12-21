import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkSchedule } from './constraints/check.js'
import type { Shift } from './constraints/model.js'
import { openPlaces } from './fill/demand.js'
import { fillDraft, type FillInput } from './fill/fill-draft.js'
import { calculatePay } from './pay/calculate.js'
import { employee, rulebook, shift } from './test-data.js'
import { addDays, minute } from './time.js'

// A fixed seed keeps every commit of the history reproducible.
fc.configureGlobal({ seed: 20261221 })

const zones = ['Europe/Kyiv', 'Europe/Warsaw'] as const
/** The Sundays in 2027 on whose night the clocks move. */
const transitionEves = ['2027-03-27', '2027-10-30']

const interval = fc.record({
  zone: fc.constantFrom(...zones),
  date: fc.oneof(
    fc.constantFrom(...transitionEves, '2027-01-31'),
    fc.integer({ min: 0, max: 300 }).map((days) => addDays('2027-01-01', days)),
  ),
  from: fc.integer({ min: 18 * 60, max: 24 * 60 - 1 }),
  length: fc.integer({ min: 1, max: 14 * 60 }),
})

describe('pay', () => {
  it('splits paid minutes into lines that add up exactly, also on transition nights', async () => {
    await fc.assert(
      fc.property(interval, ({ zone, date, from, length }) => {
        const clock = `${Math.floor(from / 60)}:${from % 60}`
        const base = shift(date, clock, '12:00', { zone })
        const worked = { ...base, shiftId: base.id, end: base.start + length * minute }
        const result = calculatePay({
          worked: [worked],
          rates: [{ position: 'barista', validFrom: '2026-01-01', perHour: 3333 }],
          holidays: new Set([`${worked.country}:${addDays(date, 1)}` as const]),
          rules: rulebook,
          month: date.slice(0, 7),
        })
        const next = calculatePay({
          worked: [worked],
          rates: [{ position: 'barista', validFrom: '2026-01-01', perHour: 3333 }],
          holidays: new Set(),
          rules: rulebook,
          month: addDays(`${date.slice(0, 7)}-28`, 7).slice(0, 7),
        })
        const paid = [...result, ...next]
          .flatMap((point) => point.lines)
          .filter((line) => line.category !== 'night')
          .reduce((sum, line) => sum + line.minutes, 0)
        expect(paid).toBe(length)
      }),
    )
  })
})

const staff = fc.array(
  fc.record({
    contractMinutes: fc.integer({ min: 0, max: 2880 }),
    positions: fc.subarray(['barista', 'cashier'] as const),
    minor: fc.boolean(),
    busyWeekday: fc.integer({ min: 1, max: 7 }),
    leaveDay: fc.integer({ min: 0, max: 13 }),
  }),
  { minLength: 1, maxLength: 4 },
)

const demand = fc.array(
  fc.record({
    weekday: fc.integer({ min: 1, max: 7 }),
    fromMinute: fc.constantFrom(360, 420, 900, 1080),
    length: fc.integer({ min: 240, max: 720 }),
    position: fc.constantFrom('barista' as const, 'cashier' as const),
    count: fc.integer({ min: 1, max: 2 }),
  }),
  { minLength: 1, maxLength: 7 },
)

const week = '2027-03-22'

const problem = fc.record({ staff, demand }).map(({ staff: people, demand: templates }) => {
  const places = openPlaces(
    { id: 'podil', country: 'UA', zone: 'Europe/Kyiv' },
    week,
    templates.map((item) => ({
      ...item,
      pointId: 'podil',
      toMinute: (item.fromMinute + item.length) % 1440,
    })),
    [],
  )
  const unique = [...new Map(places.map((place) => [place.id, place])).values()]
  const candidates = people.map((item, index) => {
    const leave = addDays(week, item.leaveDay)
    return {
      employee: employee({
        id: `e${index}`,
        contractMinutes: item.contractMinutes,
        positions: item.positions,
        birthDate: item.minor ? '2010-01-01' : '2000-01-01',
        unavailability: [{ weekday: item.busyWeekday, fromMinute: 0, toMinute: 720 }],
        leaves: [{ from: leave, to: leave }],
      }),
      shifts: [] as Shift[],
    }
  })
  return { weekStart: week, places: unique, candidates, rules: rulebook } satisfies FillInput
})

describe('fill draft', () => {
  it('never returns a schedule that breaks a rule', async () => {
    await fc.assert(
      fc.property(problem, (input) => {
        const result = fillDraft(input)
        for (const { employee: person } of input.candidates) {
          const ids = result.assignments
            .filter((item) => item.employeeId === person.id)
            .map((item) => item.shiftId)
          const held = input.places.filter((place) => ids.includes(place.id))
          expect(checkSchedule(person, held, rulebook)).toEqual([])
        }
        expect(result.assignments.length + result.unfilled.length).toBe(input.places.length)
        for (const empty of result.unfilled) {
          expect(empty.refusals.every((refusal) => refusal.codes.length > 0)).toBe(true)
        }
      }),
      { numRuns: 50 },
    )
  }, 60_000)

  it('does not depend on the order of its input', async () => {
    await fc.assert(
      fc.property(problem, fc.integer({ min: 0, max: 20 }), (input, turn) => {
        const rotate = <T>(items: readonly T[]): T[] =>
          [...items.slice(turn % items.length), ...items.slice(0, turn % items.length)].reverse()
        const shuffled = {
          ...input,
          places: input.places.length > 0 ? rotate(input.places) : [],
          candidates: rotate(input.candidates),
        }
        expect(fillDraft(shuffled)).toEqual(fillDraft(input))
      }),
      { numRuns: 50 },
    )
  }, 60_000)
})
