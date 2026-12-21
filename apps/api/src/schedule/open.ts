import type { ShiftView } from '@shifts/contracts'
import { assignments, employeePoints, shifts, weeks, type Executor } from '@shifts/db'
import { and, eq, gt, inArray, isNull } from 'drizzle-orm'
import { fittingShifts } from '../shared/fit.js'
import { loadRulebook, loadShifts } from '../shared/load.js'
import { viewShifts } from '../shared/views.js'

/** A shift can still be taken before it starts; an urgent one until it ends. */
export const stillOpen = (shift: { start: number; end: number; urgent: boolean }, now: number) =>
  shift.urgent ? shift.end > now : shift.start > now

/** Published free shifts the employee may take without breaking a rule, urgent ones first. */
export async function openShiftsFor(
  db: Executor,
  employeeId: string,
  now: number,
): Promise<ShiftView[]> {
  const rows = await db
    .select({ id: shifts.id, urgent: shifts.urgent })
    .from(shifts)
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .innerJoin(employeePoints, eq(employeePoints.pointId, shifts.pointId))
    .leftJoin(assignments, eq(assignments.shiftId, shifts.id))
    .where(
      and(
        eq(employeePoints.employeeId, employeeId),
        eq(weeks.status, 'published'),
        isNull(shifts.cancelledAt),
        isNull(assignments.shiftId),
        gt(shifts.endsAt, now),
      ),
    )
  if (rows.length === 0) return []
  const urgent = new Set(rows.filter((row) => row.urgent).map((row) => row.id))
  const free = await loadShifts(
    db,
    inArray(
      shifts.id,
      rows.map((row) => row.id),
    ),
  )
  const rulebook = await loadRulebook(db)
  const open = free.filter((shift) => stillOpen({ ...shift, urgent: urgent.has(shift.id) }, now))
  const fits = await fittingShifts(db, employeeId, open, rulebook)
  if (fits.length === 0) return []
  const views = await viewShifts(db, inArray(shifts.id, fits))
  return views.sort((a, b) => Number(b.urgent) - Number(a.urgent))
}
