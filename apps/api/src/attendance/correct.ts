import type { Correction } from '@shifts/contracts'
import { assignments, currentRequestId, noShows, punches, shifts, weeks } from '@shifts/db'
import { lockScheduleRows } from '@shifts/db'
import { addDays, localDate, toInstant, weekStart } from '@shifts/domain'
import { and, eq, isNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { ProblemError } from '../http/problem.js'
import type { Change } from '../manager/shifts.js'
import { carryCorrections } from '../payroll/close.js'
import { loadShifts } from '../shared/load.js'
import { minuteOf } from '../shared/views.js'
import { punchesInForce } from './punches.js'

const dayMs = 24 * 60 * 60 * 1000

const invalid = (path: string, message: string) =>
  new ProblemError('validation', { fields: [{ path, message }] })

/** A published shift of the point that the employee holds or missed, locked. */
async function correctable({ tx, point }: Change, shiftId: string, employeeId: string) {
  await lockScheduleRows(tx, { employeeIds: [employeeId], shiftIds: [shiftId] })
  const [row] = await tx
    .select({ id: shifts.id })
    .from(shifts)
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(
      and(
        eq(shifts.id, shiftId),
        eq(shifts.pointId, point.id),
        eq(weeks.status, 'published'),
        isNull(shifts.cancelledAt),
      ),
    )
  const [held] = await tx
    .select()
    .from(assignments)
    .where(and(eq(assignments.shiftId, shiftId), eq(assignments.employeeId, employeeId)))
  const [missed] = await tx
    .select()
    .from(noShows)
    .where(and(eq(noShows.shiftId, shiftId), eq(noShows.employeeId, employeeId)))
  if (!row || (!held && !missed)) throw new ProblemError('not_found')
  const [shift] = await loadShifts(tx, eq(shifts.id, shiftId))
  return shift!
}

/** Adds a record that says who changed the timesheet and why; nothing is rewritten. */
export async function correctAttendance(change: Change, correction: Correction): Promise<void> {
  const { tx, user, now } = change
  const { shiftId, employeeId, reason } = correction
  const shift = await correctable(change, shiftId, employeeId)
  const journal = await punchesInForce(tx, [shiftId])
  const arrived = journal.of(shiftId, employeeId, 'in')
  const kind = correction.kind === 'punch' ? correction.punch : 'in'
  let at: number
  if (correction.kind === 'approve_early') {
    if (!arrived) throw invalid('body.kind', 'there is no arrival to approve')
    at = arrived.at
  } else {
    try {
      at = toInstant(correction.date, minuteOf(correction.time), shift.zone)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      throw invalid('body.time', 'this local time does not exist')
    }
    if (at > now || at < shift.start - dayMs || at > shift.end + dayMs) {
      throw invalid('body.time', 'is not a time of this shift')
    }
    const other = journal.of(shiftId, employeeId, kind === 'in' ? 'out' : 'in')
    if (other && (kind === 'in' ? at >= other.at : at <= other.at)) {
      throw invalid('body.time', 'the departure must be after the arrival')
    }
  }
  const id = randomUUID()
  await tx.insert(punches).values({
    id,
    shiftId,
    employeeId,
    kind,
    at,
    source: 'manager',
    earlyApproved: correction.kind === 'approve_early',
    reason,
    correctsId: journal.of(shiftId, employeeId, kind)?.id ?? null,
    createdBy: user.id,
    createdAt: now,
    requestId: currentRequestId(),
  })
  // Overtime counts by weeks, so a change can reach both months of the shift's week.
  const monday = weekStart(localDate(shift.start, shift.zone))
  const months = [...new Set([monday, addDays(monday, 6)].map((date) => date.slice(0, 7)))]
  await carryCorrections(tx, {
    employeeId,
    pointId: shift.pointId,
    punchId: id,
    months,
    now,
  })
}
