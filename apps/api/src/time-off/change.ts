import type { TimeOffView } from '@shifts/contracts'
import { assignments, punches, shifts, timeOff, users, weeks, type Executor } from '@shifts/db'
import { lockScheduleRows } from '@shifts/db'
import type { Transaction } from '@shifts/db'
import { addDays, checkSchedule, dayStart } from '@shifts/domain'
import { and, desc, eq, gt, inArray, ne, lte, gte, type SQL } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { ProblemError } from '../http/problem.js'
import { record, type Change } from '../manager/shifts.js'
import { loadPeople, loadRulebook } from '../shared/load.js'
import { announceFree, notify, notifyManagers } from '../shared/notify.js'

export async function viewTimeOff(db: Executor, where: SQL | undefined): Promise<TimeOffView[]> {
  const rows = await db
    .select({ request: timeOff, name: users.name })
    .from(timeOff)
    .innerJoin(users, eq(users.id, timeOff.employeeId))
    .where(where)
    .orderBy(desc(timeOff.fromDate), timeOff.id)
  return rows.map(({ request, name }) => ({
    id: request.id,
    employee: { id: request.employeeId, name },
    from: request.fromDate,
    to: request.toDate,
    status: request.status,
  }))
}

/** Two live requests of one person never cover the same day. */
export async function requestTimeOff(
  tx: Transaction,
  employeeId: string,
  { from, to }: { from: string; to: string },
  now: number,
): Promise<string> {
  await lockScheduleRows(tx, { employeeIds: [employeeId] })
  const clashes = await tx
    .select({ id: timeOff.id })
    .from(timeOff)
    .where(
      and(
        eq(timeOff.employeeId, employeeId),
        ne(timeOff.status, 'rejected'),
        lte(timeOff.fromDate, to),
        gte(timeOff.toDate, from),
      ),
    )
  if (clashes.length > 0) throw new ProblemError('time_off_state')
  const id = randomUUID()
  await tx.insert(timeOff).values({
    id,
    employeeId,
    fromDate: from,
    toDate: to,
    status: 'pending',
    requestedAt: now,
  })
  return id
}

/** Approval takes the person off the published shifts it overlaps and frees them. */
async function release(change: Change, employeeId: string, from: string, to: string) {
  const { tx, point, now } = change
  const scope = {
    from: dayStart(from, point.zone),
    to: dayStart(addDays(to, 1), point.zone),
    date: to,
  }
  const person = (await loadPeople(tx, [employeeId], scope)).get(employeeId)!
  const rulebook = await loadRulebook(tx)
  // The domain decides what counts as overlapping leave, the same as when assigning.
  const overlapping = new Set(
    checkSchedule(person.employee, person.shifts, rulebook)
      .filter((item) => item.code === 'unavailable_leave')
      .map((item) => item.shiftId),
  )
  const ahead = person.shifts.filter((shift) => overlapping.has(shift.id) && shift.end > now)
  // Worked time hangs on the shift: one with a punch stays, as when a manager removes a shift.
  const punched = ahead.length
    ? await tx
        .select({ shiftId: punches.shiftId })
        .from(punches)
        .where(
          and(
            inArray(
              punches.shiftId,
              ahead.map((shift) => shift.id),
            ),
            eq(punches.employeeId, employeeId),
          ),
        )
    : []
  const candidates = ahead.filter((shift) => !punched.some((row) => row.shiftId === shift.id))
  if (candidates.length === 0) return
  const published = await tx
    .select({ id: shifts.id, weekId: weeks.id })
    .from(shifts)
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(
      and(
        inArray(
          shifts.id,
          candidates.map((shift) => shift.id),
        ),
        eq(weeks.status, 'published'),
        gt(shifts.endsAt, now),
      ),
    )
  await lockScheduleRows(tx, { shiftIds: published.map((row) => row.id) })
  for (const row of published) {
    await tx.delete(assignments).where(eq(assignments.shiftId, row.id))
    await record(change, row.weekId, row.id, 'updated', [employeeId])
  }
  const freed = candidates.filter((shift) => published.some((row) => row.id === shift.id))
  await announceFree(tx, now, freed, rulebook, to)
  for (const pointId of new Set(freed.map((shift) => shift.pointId))) {
    const [shift] = freed.filter((item) => item.pointId === pointId)
    await notifyManagers(tx, now, pointId, {
      kind: 'shifts_released',
      payload: { shiftIds: freed.filter((item) => item.pointId === pointId).map((item) => item.id) },
      dedupeKey: `shifts_released:${shift!.id}:${change.now}`,
    })
  }
}

export async function decideTimeOff(change: Change, id: string, approve: boolean): Promise<void> {
  const { tx, user, point, now } = change
  const [seen] = await tx.select().from(timeOff).where(eq(timeOff.id, id))
  if (!seen) throw new ProblemError('not_found')
  await lockScheduleRows(tx, { employeeIds: [seen.employeeId] })
  const [request] = await tx.select().from(timeOff).where(eq(timeOff.id, id)).for('update')
  const person = (
    await loadPeople(tx, [seen.employeeId], {
      from: dayStart(seen.fromDate, point.zone),
      to: dayStart(addDays(seen.toDate, 1), point.zone),
      date: seen.toDate,
    })
  ).get(seen.employeeId)
  if (!person?.employee.pointIds.includes(point.id)) {
    throw new ProblemError('not_found')
  }
  if (request!.status !== 'pending') throw new ProblemError('time_off_state')
  const status = approve ? 'approved' : 'rejected'
  await tx.update(timeOff).set({ status, decidedBy: user.id, decidedAt: now }).where(eq(timeOff.id, id))
  if (approve) await release(change, seen.employeeId, seen.fromDate, seen.toDate)
  const kind = approve ? 'time_off_approved' : 'time_off_declined'
  await notify(tx, now, [
    { userId: seen.employeeId, kind, payload: { timeOffId: id }, dedupeKey: `${kind}:${id}` },
  ])
}
