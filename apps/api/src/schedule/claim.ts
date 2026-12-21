import type { ShiftView } from '@shifts/contracts'
import { assignments, shifts, weeks, type Transaction } from '@shifts/db'
import { lockScheduleRows } from '@shifts/db'
import { localDate } from '@shifts/domain'
import { eq } from 'drizzle-orm'
import { ProblemError } from '../http/problem.js'
import { brokenBy, loadPeople, loadRulebook, loadShifts } from '../shared/load.js'
import { violationViews, viewShifts } from '../shared/views.js'
import { stillOpen } from './open.js'

/** Gives a free shift to exactly one of those who ask, checked on the rows as they are now. */
export async function claimShift(
  tx: Transaction,
  employeeId: string,
  shiftId: string,
  now: number,
): Promise<ShiftView> {
  await lockScheduleRows(tx, { employeeIds: [employeeId], shiftIds: [shiftId] })
  const [row] = await tx
    .select({ urgent: shifts.urgent, status: weeks.status })
    .from(shifts)
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(eq(shifts.id, shiftId))
  const [shift] = await loadShifts(tx, eq(shifts.id, shiftId))
  // A draft is seen by its manager only, so to anybody else it does not exist.
  if (!row || !shift || row.status !== 'published') throw new ProblemError('not_found')
  const [holder] = await tx.select().from(assignments).where(eq(assignments.shiftId, shiftId))
  if (holder || !stillOpen({ ...shift, urgent: row.urgent }, now)) {
    throw new ProblemError('shift_taken')
  }
  const scope = { from: shift.start, to: shift.end, date: localDate(shift.start, shift.zone) }
  const person = (await loadPeople(tx, [employeeId], scope)).get(employeeId)!
  const broken = brokenBy(person, { add: [shift] }, await loadRulebook(tx))
  if (broken.length > 0) {
    throw new ProblemError('rule_violation', {
      violations: violationViews(broken, employeeId, [...person.shifts, shift]),
    })
  }
  await tx.insert(assignments).values({
    shiftId,
    employeeId,
    startsAt: shift.start,
    endsAt: shift.end,
    assignedAt: now,
  })
  const [view] = await viewShifts(tx, eq(shifts.id, shiftId))
  return view!
}
