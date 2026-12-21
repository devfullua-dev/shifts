import { demandTemplates, employeePoints, points, shifts, weeks, type Executor } from '@shifts/db'
import { addDays, dayStart, type DemandPoint, type Rulebook, type Shift } from '@shifts/domain'
import { and, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import type { SessionUser } from '../auth/session.js'
import { ProblemError } from '../http/problem.js'
import { loadPeople, loadRulebook, loadShifts, type Person } from '../shared/load.js'

export interface PointRow extends DemandPoint {
  name: string
}

/** A manager sees only their own point; another one does not exist for them. */
export async function managedPoint(
  db: Executor,
  user: SessionUser,
  pointId: string,
): Promise<PointRow> {
  const [point] = await db
    .select({ id: points.id, name: points.name, country: points.country, zone: points.timeZone })
    .from(points)
    .where(eq(points.id, pointId))
  if (!point || user.managedPointId !== pointId) throw new ProblemError('not_found')
  return point
}

/**
 * The week row, made on first use and locked so that changes of one week go one by one. The lock
 * leaves the key alone, so a journal row written by another flow does not wait for it.
 */
export async function lockWeek(db: Executor, pointId: string, weekStart: string) {
  await db
    .insert(weeks)
    .values({ id: randomUUID(), pointId, weekStart, status: 'draft' })
    .onConflictDoNothing()
  const [week] = await db
    .select()
    .from(weeks)
    .where(and(eq(weeks.pointId, pointId), eq(weeks.weekStart, weekStart)))
    .for('no key update')
  return week!
}

export interface WeekData {
  point: PointRow
  weekStart: string
  status: 'draft' | 'published'
  shifts: Shift[]
  people: Person[]
  templates: (typeof demandTemplates.$inferSelect)[]
  rulebook: Rulebook
}

/** Everything the grid, publishing and filling look at. */
export async function loadWeek(db: Executor, point: PointRow, weekStart: string): Promise<WeekData> {
  const [week] = await db
    .select()
    .from(weeks)
    .where(and(eq(weeks.pointId, point.id), eq(weeks.weekStart, weekStart)))
  const own = week ? await loadShifts(db, eq(shifts.weekId, week.id)) : []
  const staff = await db
    .select({ id: employeePoints.employeeId })
    .from(employeePoints)
    .where(eq(employeePoints.pointId, point.id))
  const people = await loadPeople(
    db,
    staff.map((row) => row.id),
    {
      from: dayStart(weekStart, point.zone),
      to: dayStart(addDays(weekStart, 7), point.zone),
      date: addDays(weekStart, 6),
    },
  )
  const templates = await db
    .select()
    .from(demandTemplates)
    .where(inArray(demandTemplates.pointId, [point.id]))
  return {
    point,
    weekStart,
    status: week?.status ?? 'draft',
    shifts: own,
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    templates,
    rulebook: await loadRulebook(db),
  }
}
