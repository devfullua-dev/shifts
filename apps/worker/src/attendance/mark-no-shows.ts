import {
  assignments,
  currentRequestId,
  freeShiftNotices,
  lockScheduleRows,
  noShows,
  points,
  punches,
  shifts,
  users,
  weeks,
  type Executor,
  type Transaction,
} from '@shifts/db'
import { shiftDeadlines, type Rulebook } from '@shifts/domain'
import { and, eq, isNull, lte, notExists } from 'drizzle-orm'
import { forEachItem, type JobContext } from '../jobs/context.js'
import { writeNotification } from '../notifications/write-notification.js'
import { findEligible } from '../shifts/find-eligible.js'
import { loadRulebook, shiftColumns, toShift } from '../shifts/shift-rows.js'

/** Assigned shifts of published weeks that have started and have no punch-in. */
const findUnpunched = (db: Executor, now: number, shiftId?: string) =>
  db
    .select({
      ...shiftColumns,
      employeeId: assignments.employeeId,
      assignedAt: assignments.assignedAt,
    })
    .from(assignments)
    .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
    .innerJoin(points, eq(points.id, shifts.pointId))
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(
      and(
        eq(weeks.status, 'published'),
        isNull(shifts.cancelledAt),
        lte(shifts.startsAt, now),
        shiftId === undefined ? undefined : eq(shifts.id, shiftId),
        notExists(
          db
            .select()
            .from(punches)
            .where(
              and(
                eq(punches.shiftId, assignments.shiftId),
                eq(punches.employeeId, assignments.employeeId),
                eq(punches.kind, 'in'),
              ),
            ),
        ),
      ),
    )

type Candidate = Awaited<ReturnType<typeof findUnpunched>>[number]

/** Somebody who took the shift after its start gets the same time to punch in as at its start. */
function isDue(row: Candidate, rules: Rulebook, now: number): boolean {
  const grace = shiftDeadlines(toShift(row), rules).noShowAt - row.startsAt
  return row.assignedAt < row.endsAt && now >= Math.max(row.startsAt, row.assignedAt) + grace
}

async function release(
  transaction: Transaction,
  row: Candidate,
  rules: Rulebook,
  now: number,
): Promise<boolean> {
  const { id: shiftId, employeeId } = row
  const marked = await transaction
    .insert(noShows)
    .values({ shiftId, employeeId, detectedAt: now })
    .onConflictDoNothing()
    .returning()
  if (marked.length === 0) return false
  await transaction.delete(assignments).where(eq(assignments.shiftId, shiftId))
  await transaction.update(shifts).set({ urgent: true }).where(eq(shifts.id, shiftId))
  const managers = await transaction
    .select({ id: users.id })
    .from(users)
    .where(eq(users.managedPointId, row.pointId))
  for (const manager of managers) {
    await writeNotification(
      transaction,
      {
        userId: manager.id,
        dedupeKey: `no-show:${shiftId}:${employeeId}:${manager.id}`,
        createdAt: now,
      },
      { kind: 'no_show', payload: { shiftId, employeeId } },
    )
  }
  if (row.endsAt <= now) return true
  const eligible = await findEligible(transaction, toShift(row), rules)
  const notices = eligible
    .filter((userId) => userId !== employeeId)
    .map((userId) => ({
      id: crypto.randomUUID(),
      userId,
      shiftId,
      releasedAt: now,
      requestId: currentRequestId(),
    }))
  if (notices.length > 0) {
    await transaction.insert(freeShiftNotices).values(notices).onConflictDoNothing()
  }
  return true
}

export async function markNoShows(context: JobContext): Promise<void> {
  const now = context.clock.now().getTime()
  const rules = await loadRulebook(context.db)
  const due = (await findUnpunched(context.db, now)).filter((row) => isDue(row, rules, now))
  await forEachItem(context, due, async (candidate) => {
    const released = await context.db.transaction(async (transaction) => {
      await lockScheduleRows(transaction, {
        employeeIds: [candidate.employeeId],
        shiftIds: [candidate.id],
      })
      const [row] = await findUnpunched(transaction, now, candidate.id)
      if (row?.employeeId !== candidate.employeeId || !isDue(row, rules, now)) return false
      return release(transaction, row, rules, now)
    })
    if (released) context.logger.info({ shiftId: candidate.id }, 'shift marked as no-show')
  })
}
