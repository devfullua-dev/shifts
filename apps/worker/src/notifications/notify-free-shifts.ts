import {
  assignments,
  freeShiftNotices,
  notifications,
  shifts,
  users,
  type Transaction,
} from '@shifts/db'
import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm'
import { forEachItem, type JobContext } from '../jobs/context.js'
import { writeNotification } from './write-notification.js'

/** At most one notification about free shifts per employee in this time (assignment). */
export const digestIntervalMs = 10 * 60_000

async function sendDigest(
  transaction: Transaction,
  userId: string,
  now: number,
): Promise<number> {
  await transaction
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .for('no key update')
  const recent = await transaction
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.kind, 'free_shifts'),
        gt(notifications.createdAt, now - digestIntervalMs),
      ),
    )
    .limit(1)
  if (recent.length > 0) return 0
  const pending = await transaction
    .select({
      id: freeShiftNotices.id,
      shiftId: freeShiftNotices.shiftId,
      requestId: freeShiftNotices.requestId,
      takenBy: assignments.employeeId,
      cancelledAt: shifts.cancelledAt,
      endsAt: shifts.endsAt,
    })
    .from(freeShiftNotices)
    .innerJoin(shifts, eq(shifts.id, freeShiftNotices.shiftId))
    .leftJoin(assignments, eq(assignments.shiftId, shifts.id))
    .where(and(eq(freeShiftNotices.userId, userId), isNull(freeShiftNotices.notificationId)))
    .orderBy(asc(freeShiftNotices.releasedAt), asc(freeShiftNotices.id))
  const isFree = (row: (typeof pending)[number]) =>
    row.takenBy === null && row.cancelledAt === null && row.endsAt > now
  const stale = pending.filter((row) => !isFree(row))
  if (stale.length > 0) {
    const ids = stale.map((row) => row.id)
    await transaction.delete(freeShiftNotices).where(inArray(freeShiftNotices.id, ids))
  }
  const free = pending.filter(isFree)
  const [first] = free
  if (!first) return 0
  const shiftIds = [...new Set(free.map((row) => row.shiftId))]
  const notificationId = await writeNotification(
    transaction,
    { userId, dedupeKey: `free-shifts:${first.id}`, createdAt: now, requestId: first.requestId },
    { kind: 'free_shifts', payload: { shiftIds } },
  )
  if (notificationId === undefined) return 0
  const ids = free.map((row) => row.id)
  await transaction
    .update(freeShiftNotices)
    .set({ notificationId })
    .where(inArray(freeShiftNotices.id, ids))
  return shiftIds.length
}

export async function notifyFreeShifts(context: JobContext): Promise<void> {
  const now = context.clock.now().getTime()
  const waiting = await context.db
    .selectDistinct({ userId: freeShiftNotices.userId })
    .from(freeShiftNotices)
    .where(isNull(freeShiftNotices.notificationId))
  await forEachItem(context, waiting, async ({ userId }) => {
    const sent = await context.db.transaction((transaction) =>
      sendDigest(transaction, userId, now),
    )
    if (sent > 0) context.logger.info({ userId, shifts: sent }, 'free shifts notification written')
  })
}
