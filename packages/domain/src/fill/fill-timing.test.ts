import { describe, expect, it } from 'vitest'
import { employee, rulebook } from '../test-data.js'
import { openPlaces, type DemandTemplate } from './demand.js'
import { fillDraft } from './fill-draft.js'

// Kept apart from the behaviour tests: instrumented mutation runs would distort the time limit.
const week = '2027-01-04'
const point = { id: 'podil', country: 'UA', zone: 'Europe/Kyiv' } as const
const person = (id: string, contractMinutes: number, patch = {}) => ({
  employee: employee({ id, contractMinutes, ...patch }),
  shifts: [],
})
const template = (weekdayNumber: number, count = 1): DemandTemplate => ({
  pointId: 'podil',
  weekday: weekdayNumber,
  fromMinute: 420,
  toMinute: 900,
  position: 'barista',
  count,
})

/** The domain has no clock of its own and no Node types; the runner provides this one. */
declare const performance: { now(): number }

/** Runs of one size; the median is the speed, so one slow run on a busy machine decides nothing. */
const runs = 5
const limitMs = 2000
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!

describe('fill draft speed', () => {
  /** Seven days of five places for eighteen people, the size of one seeded point. */
  const sizes = [18, 5]
  it.each(sizes)('fills a week with %i people within two seconds (median of five runs)', { timeout: 60_000 }, (size) => {
    const demand = [1, 2, 3, 4, 5, 6, 7].flatMap((day) => [
      template(day, 2),
      { ...template(day, 2), fromMinute: 900, toMinute: 1320 },
      { ...template(day), position: 'cashier' as const, fromMinute: 540, toMinute: 1080 },
    ])
    const candidates = Array.from({ length: size }, (_, index) =>
      person(`p${String(index).padStart(2, '0')}`, index % 2 === 0 ? 2400 : 1200, {
        positions: index % 3 === 0 ? ['barista', 'cashier'] : ['barista'],
      }),
    )
    const fill = () =>
      fillDraft({
        weekStart: week,
        places: openPlaces(point, week, demand, []),
        candidates,
        rules: rulebook,
      })
    const result = fill()
    const times = Array.from({ length: runs }, () => {
      const started = performance.now()
      fill()
      return performance.now() - started
    })
    expect(median(times)).toBeLessThan(limitMs)
    // Five people cannot cover 273 hours of demand, so the search works against refusals.
    expect(result.score.unfilled === 0).toBe(size === 18)
  })
})
