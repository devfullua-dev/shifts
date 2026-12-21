import {
  addDays,
  createRulebook,
  fillDraft,
  openPlaces,
  toInstant,
  type Employee,
  type Shift,
} from '@shifts/domain'
import type { LocalDate } from '@shifts/contracts'
import type { Rule } from '@shifts/contracts'
import { seedId } from './ids.js'
import { employeeIdOf, pointId, seedEmployees, seedPoints } from './people.js'
import { seedTemplates } from './demand.js'

/** The Monday the whole seed is counted from. Nothing depends on the day it runs. */
export const anchorWeek: LocalDate = '2026-12-21'

const publishedWeeks = [-28, -21, -14, -7].map((days) => addDays(anchorWeek, days))
const draftWeeks = [0, 7].map((days) => addDays(anchorWeek, days))

export const seedUnavailability = [
  { employeeId: employeeIdOf('Дмитро Савченко'), weekday: 2, fromMinute: 480, toMinute: 840 },
  { employeeId: employeeIdOf('Jakub Szymański'), weekday: 4, fromMinute: 780, toMinute: 1380 },
]

export const seedLeaves = [
  { name: 'Олена Кравчук', from: '2026-12-24', to: '2026-12-27', status: 'approved' as const },
  { name: 'Piotr Nowak', from: '2026-12-30', to: '2026-12-31', status: 'pending' as const },
]

const domainEmployees: Employee[] = seedEmployees.map((person) => ({
  id: person.id,
  birthDate: person.birthDate,
  positions: person.positions,
  pointIds: person.points.map(pointId),
  contractMinutes: person.contractMinutes,
  unavailability: seedUnavailability.filter((item) => item.employeeId === person.id),
  leaves: seedLeaves.filter(
    (leave) => leave.status === 'approved' && employeeIdOf(leave.name) === person.id,
  ),
  overtimeWeeks: [],
}))

export interface PlannedShift extends Shift {
  weekId: string
  employeeId: string | undefined
  publishedAt: number | undefined
}

export interface PlannedWeek {
  id: string
  pointId: string
  weekStart: LocalDate
  status: 'draft' | 'published'
  publishedAt: number | null
}

/**
 * Builds the weeks in calendar order with the same "fill the draft" rules the application uses.
 * Draft weeks hold Monday and Tuesday only; the rest is left for the manager to fill.
 */
export function planSchedule(rules: readonly Rule[]) {
  const rulebook = createRulebook(rules)
  const weeks: PlannedWeek[] = []
  const shifts: PlannedShift[] = []
  const held = new Map<string, Shift[]>()
  for (const weekStart of [...publishedWeeks, ...draftWeeks]) {
    const draft = draftWeeks.includes(weekStart)
    for (const point of seedPoints) {
      const id = pointId(point.code)
      const weekId = seedId(`week:${point.code}:${weekStart}`)
      const publishedAt = draft ? undefined : toInstant(addDays(weekStart, -3), 720, point.timeZone)
      weeks.push({
        id: weekId,
        pointId: id,
        weekStart,
        status: draft ? 'draft' : 'published',
        publishedAt: publishedAt ?? null,
      })
      const templates = seedTemplates.filter((item) => !draft || item.weekday <= 2)
      const demandPoint = { id, country: point.country, zone: point.timeZone }
      const places = openPlaces(demandPoint, weekStart, templates, [])
      const candidates = domainEmployees
        .filter((employee) => employee.pointIds.includes(id))
        .map((employee) => ({ employee, shifts: held.get(employee.id) ?? [] }))
      const { assignments } = fillDraft({ weekStart, places, candidates, rules: rulebook })
      const holders = new Map(assignments.map((item) => [item.shiftId, item.employeeId]))
      for (const place of places) {
        const shift = { ...place, id: seedId(`shift:${place.id}`) }
        const employeeId = holders.get(place.id)
        shifts.push({ ...shift, weekId, employeeId, publishedAt })
        if (employeeId) held.set(employeeId, [...(held.get(employeeId) ?? []), shift])
      }
    }
  }
  return { weeks, shifts }
}
