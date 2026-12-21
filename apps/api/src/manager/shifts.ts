import type { RouteInput, apiRoutes } from '@shifts/contracts'
import {
  assignments,
  currentRequestId,
  punches,
  scheduleChanges,
  shifts,
  weeks,
  type Transaction,
} from '@shifts/db'
import { lockScheduleRows } from '@shifts/db'
import { localDate, localInterval, weekStart as mondayOf, type Shift } from '@shifts/domain'
import { and, eq, isNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import type { SessionUser } from '../auth/session.js'
import { ProblemError } from '../http/problem.js'
import { brokenBy, loadPeople, loadRulebook, loadShifts } from '../shared/load.js'
import { announceFree, notify } from '../shared/notify.js'
import { minuteOf, violationViews } from '../shared/views.js'
import { emptyShiftFaults } from './faults.js'
import { lockWeek, type PointRow } from './week-data.js'

type ShiftBody = RouteInput<typeof apiRoutes.createShift>['body']

export interface Change {
  tx: Transaction
  user: SessionUser
  point: PointRow
  now: number
}

function intervalOf(point: PointRow, body: ShiftBody) {
  try {
    return localInterval(
      body.date,
      minuteOf(body.startTime),
      minuteOf(body.endTime),
      point.zone,
    )
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    throw new ProblemError('validation', {
      fields: [{ path: 'body.startTime', message: 'this local time does not exist' }],
    })
  }
}

/** Refuses the change when it breaks something that was not broken before. */
async function assertAllowed(change: Change, shift: Shift, employeeId: string | null) {
  const { tx } = change
  const rulebook = await loadRulebook(tx)
  if (employeeId === null) {
    const faults = emptyShiftFaults(shift, rulebook)
    if (faults.length === 0) return rulebook
    throw new ProblemError('rule_violation', {
      violations: violationViews(faults, null, [shift]),
    })
  }
  const scope = { from: shift.start, to: shift.end, date: localDate(shift.start, shift.zone) }
  const person = (await loadPeople(tx, [employeeId], scope)).get(employeeId)
  if (!person) throw new ProblemError('not_found')
  const broken = brokenBy(person, { add: [shift] }, rulebook)
  if (broken.length === 0) return rulebook
  throw new ProblemError('rule_violation', {
    violations: violationViews(broken, employeeId, [...person.shifts, shift]),
  })
}

/** A change of a published week is journalled and told to everyone it touches. */
export async function record(
  change: Change,
  weekId: string,
  shiftId: string,
  action: 'created' | 'updated' | 'deleted',
  touched: readonly (string | null | undefined)[],
): Promise<void> {
  const { tx, user, now } = change
  const changeId = randomUUID()
  const people = [...new Set(touched.filter((id): id is string => typeof id === 'string'))]
  await tx.insert(scheduleChanges).values({
    id: changeId,
    weekId,
    shiftId,
    actorId: user.id,
    action,
    details: { employees: people },
    createdAt: now,
    requestId: currentRequestId(),
  })
  await notify(
    tx,
    now,
    people.map((userId) => ({
      userId,
      kind: 'schedule_changed',
      payload: { shiftId },
      dedupeKey: `schedule_changed:${changeId}:${userId}`,
    })),
  )
}

async function assign(change: Change, shift: Shift, employeeId: string | null) {
  await change.tx.delete(assignments).where(eq(assignments.shiftId, shift.id))
  if (employeeId === null) return
  await change.tx.insert(assignments).values({
    shiftId: shift.id,
    employeeId,
    startsAt: shift.start,
    endsAt: shift.end,
    assignedAt: change.now,
  })
}

export async function createShift(change: Change, weekStart: string, body: ShiftBody) {
  const { tx, point, now } = change
  if (mondayOf(body.date) !== weekStart) {
    throw new ProblemError('validation', {
      fields: [{ path: 'body.date', message: 'is outside this week' }],
    })
  }
  const week = await lockWeek(tx, point.id, weekStart)
  const shift: Shift = {
    id: randomUUID(),
    pointId: point.id,
    country: point.country,
    zone: point.zone,
    position: body.position,
    ...intervalOf(point, body),
  }
  await lockScheduleRows(tx, { employeeIds: body.employeeId ? [body.employeeId] : [] })
  const rulebook = await assertAllowed(change, shift, body.employeeId)
  await tx.insert(shifts).values({
    id: shift.id,
    weekId: week.id,
    pointId: point.id,
    position: shift.position,
    startsAt: shift.start,
    endsAt: shift.end,
    urgent: false,
  })
  await assign(change, shift, body.employeeId)
  if (week.status !== 'published') return
  await record(change, week.id, shift.id, 'created', [body.employeeId])
  if (!body.employeeId) await announceFree(tx, now, [shift], rulebook, body.date)
}

/** The shift with its week and holder, locked in the common order. */
async function existing(change: Change, shiftId: string, next: string | null) {
  const { tx, point } = change
  const [found] = await tx
    .select({ weekStart: weeks.weekStart })
    .from(shifts)
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(and(eq(shifts.id, shiftId), eq(shifts.pointId, point.id), isNull(shifts.cancelledAt)))
  if (!found) throw new ProblemError('not_found')
  const week = await lockWeek(tx, point.id, found.weekStart)
  const [before] = await tx.select().from(assignments).where(eq(assignments.shiftId, shiftId))
  const holder = before?.employeeId ?? null
  await lockScheduleRows(tx, {
    employeeIds: [holder, next].filter((id) => id !== null),
    shiftIds: [shiftId],
  })
  const [current] = await tx.select().from(assignments).where(eq(assignments.shiftId, shiftId))
  // A claim or a swap may have changed the holder before the locks were taken.
  if ((current?.employeeId ?? null) !== holder) throw new ProblemError('conflict')
  const [shift] = await loadShifts(tx, eq(shifts.id, shiftId))
  if (!shift) throw new ProblemError('not_found')
  // Worked time hangs on the shift: once somebody punched, only the timesheet is corrected.
  const [punched] = await tx.select().from(punches).where(eq(punches.shiftId, shiftId)).limit(1)
  if (punched) throw new ProblemError('conflict')
  return { week, holder, shift }
}

export async function updateShift(change: Change, shiftId: string, body: ShiftBody) {
  const { tx, point, now } = change
  const { week, holder, shift } = await existing(change, shiftId, body.employeeId)
  if (mondayOf(body.date) !== week.weekStart) {
    throw new ProblemError('validation', {
      fields: [{ path: 'body.date', message: 'is outside the week of the shift' }],
    })
  }
  const next: Shift = { ...shift, position: body.position, ...intervalOf(point, body) }
  const rulebook = await assertAllowed(change, next, body.employeeId)
  await tx.delete(assignments).where(eq(assignments.shiftId, shiftId))
  await tx
    .update(shifts)
    .set({ position: next.position, startsAt: next.start, endsAt: next.end })
    .where(eq(shifts.id, shiftId))
  await assign(change, next, body.employeeId)
  if (week.status !== 'published') return
  await record(change, week.id, shiftId, 'updated', [holder, body.employeeId])
  if (!body.employeeId) await announceFree(tx, now, [next], rulebook, body.date)
}

/** The row stays for the journal; the shift leaves the schedule. */
export async function deleteShift(change: Change, shiftId: string): Promise<void> {
  const { tx, now } = change
  const { week, holder } = await existing(change, shiftId, null)
  await tx.delete(assignments).where(eq(assignments.shiftId, shiftId))
  await tx.update(shifts).set({ cancelledAt: now }).where(eq(shifts.id, shiftId))
  if (week.status === 'published') await record(change, week.id, shiftId, 'deleted', [holder])
}
