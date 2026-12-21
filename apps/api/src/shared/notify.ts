import type { NotificationType } from '@shifts/contracts'
import {
  currentRequestId,
  employeePoints,
  freeShiftNotices,
  notifications,
  users,
  type Executor,
} from '@shifts/db'
import type { Rulebook, Shift } from '@shifts/domain'
import { eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import type { Deps } from './deps.js'
import { brokenBy, loadPeople } from './load.js'

export interface Notice {
  userId: string
  kind: NotificationType
  payload: Record<string, unknown>
  /** What makes the notice arrive exactly once. */
  dedupeKey: string
}

export async function notify(db: Executor, now: number, notices: readonly Notice[]): Promise<void> {
  if (notices.length === 0) return
  const requestId = currentRequestId()
  await db
    .insert(notifications)
    .values(notices.map((item) => ({ ...item, id: randomUUID(), createdAt: now, requestId })))
    .onConflictDoNothing()
}

export async function notifyManagers(
  db: Executor,
  now: number,
  pointId: string,
  notice: Omit<Notice, 'userId'>,
): Promise<void> {
  const managers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.managedPointId, pointId))
  await notify(
    db,
    now,
    managers.map(({ id }) => ({
      ...notice,
      userId: id,
      dedupeKey: `${notice.dedupeKey}:${id}`,
    })),
  )
}

/**
 * Called after the commit: a request that released shifts adds the job that tells about them,
 * so its `requestId` reaches the worker.
 */
export async function spawnFreeShiftsJob({ db, jobs }: Deps): Promise<void> {
  const requestId = currentRequestId()
  const [released] = await db
    .select({ id: freeShiftNotices.id })
    .from(freeShiftNotices)
    .where(eq(freeShiftNotices.requestId, requestId))
    .limit(1)
  if (released) jobs.notifyFreeShifts(requestId)
}

/** Queues released shifts for everyone who may take them; the worker groups them. */
export async function announceFree(
  db: Executor,
  now: number,
  freed: readonly Shift[],
  rulebook: Rulebook,
  date: string,
): Promise<void> {
  const open = freed.filter((shift) => shift.end > now)
  if (open.length === 0) return
  const staff = await db
    .selectDistinct({ id: employeePoints.employeeId })
    .from(employeePoints)
    .where(
      inArray(
        employeePoints.pointId,
        open.map((shift) => shift.pointId),
      ),
    )
  const people = await loadPeople(
    db,
    staff.map((row) => row.id),
    {
      from: Math.min(...open.map((shift) => shift.start)),
      to: Math.max(...open.map((shift) => shift.end)),
      date,
    },
  )
  const requestId = currentRequestId()
  const rows = [...people.values()].flatMap((person) =>
    open
      .filter((shift) => brokenBy(person, { add: [shift] }, rulebook).length === 0)
      .map((shift) => ({
        id: randomUUID(),
        userId: person.employee.id,
        shiftId: shift.id,
        releasedAt: now,
        requestId,
      })),
  )
  if (rows.length > 0) await db.insert(freeShiftNotices).values(rows).onConflictDoNothing()
}
