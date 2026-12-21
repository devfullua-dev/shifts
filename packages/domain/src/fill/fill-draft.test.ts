import { describe, expect, it } from 'vitest'
import { employee, rulebook, shift } from '../test-data.js'
import { openPlaces, type DemandTemplate } from './demand.js'
import { fillDraft } from './fill-draft.js'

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

describe('open places', () => {
  it('subtracts the shifts that already cover the demand', () => {
    const existing = [shift('2027-01-04', '07:00', '15:00')]
    const places = openPlaces(point, week, [template(1, 3), template(2)], existing)
    expect(places).toHaveLength(3)
    expect(new Set(places.map((place) => place.id)).size).toBe(3)
    expect(openPlaces(point, week, [template(1)], existing)).toEqual([])
  })
})

describe('open places on a transition night', () => {
  it('moves a skipped edge of a template forward instead of failing', () => {
    const night = { ...template(6), fromMinute: 1320, toMinute: 210 }
    const [place] = openPlaces(point, '2027-03-22', [night], [])
    expect(place?.start).toBe(Date.parse('2027-03-27T20:00:00Z'))
    expect(place?.end).toBe(Date.parse('2027-03-28T01:30:00Z'))
  })
})

describe('fill draft', () => {
  const places = openPlaces(point, week, [1, 2, 3].map((day) => template(day)), [])

  it('matches the contracted hours', () => {
    const result = fillDraft({
      weekStart: week,
      places,
      candidates: [person('a', 960), person('b', 480)],
      rules: rulebook,
    })
    expect(result.score).toEqual({ unfilled: 0, deviation: 0 })
    expect(result.assignments.filter((item) => item.employeeId === 'a')).toHaveLength(2)
  })

  it('moves an earlier choice to cover a place only one person can take', () => {
    const two = openPlaces(point, week, [template(1, 2)], [])
    const special = { ...two[1]!, position: 'cashier' as const }
    const result = fillDraft({
      weekStart: week,
      places: [two[0]!, special],
      candidates: [
        person('a', 480, { positions: ['barista', 'cashier'] }),
        person('b', 0),
      ],
      rules: rulebook,
    })
    expect(result.score.unfilled).toBe(0)
    expect(result.assignments).toContainEqual({ shiftId: special.id, employeeId: 'a' })
  })

  it('explains every refusal of a place left empty', () => {
    const result = fillDraft({
      weekStart: week,
      places: openPlaces(point, week, [template(1, 2)], []),
      candidates: [person('a', 480), person('c', 480, { positions: ['cashier'] })],
      rules: rulebook,
    })
    expect(result.unfilled).toHaveLength(1)
    expect(result.unfilled[0]?.refusals).toEqual([
      { employeeId: 'a', codes: ['overlap'] },
      { employeeId: 'c', codes: ['not_qualified'] },
    ])
  })

  it('counts the hours already worked at another point', () => {
    const elsewhere = shift('2027-01-08', '07:00', '15:00', { pointId: 'pechersk' })
    const busy = { ...person('a', 480), shifts: [elsewhere] }
    const result = fillDraft({
      weekStart: week,
      places: places.slice(0, 1),
      candidates: [busy, person('b', 480)],
      rules: rulebook,
    })
    expect(result.assignments[0]?.employeeId).toBe('b')
  })

  /** Seven days of five places for eighteen people, the size of one seeded point. */
  const sizes = [18, 5]
  it.each(sizes)('fills a week with %i people within two seconds', { timeout: 2000 }, (size) => {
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
    const result = fillDraft({
      weekStart: week,
      places: openPlaces(point, week, demand, []),
      candidates,
      rules: rulebook,
    })
    // Five people cannot cover 273 hours of demand, so the search works against refusals.
    expect(result.score.unfilled === 0).toBe(size === 18)
  })
})
