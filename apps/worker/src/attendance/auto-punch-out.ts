import {
  currentRequestId,
  lockScheduleRows,
  points,
  punches,
  shifts,
  type Executor,
} from '@shifts/db'
import { shiftDeadlines } from '@shifts/domain'
import { and, eq, lte, notExists } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { forEachItem, type JobContext } from '../jobs/context.js'
import { loadRulebook, shiftColumns, toShift } from '../shifts/shift-rows.js'

const punchOut = alias(punches, 'punch_out')

/** Ended shifts where somebody punched in and never punched out. */
const findOpen = (db: Executor, now: number, only?: { shiftId: string; employeeId: string }) =>
  db
    .selectDistinct({ ...shiftColumns, employeeId: punches.employeeId })
    .from(punches)
    .innerJoin(shifts, eq(shifts.id, punches.shiftId))
    .innerJoin(points, eq(points.id, shifts.pointId))
    .where(
      and(
        eq(punches.kind, 'in'),
        lte(shifts.endsAt, now),
        only ? eq(punches.shiftId, only.shiftId) : undefined,
        only ? eq(punches.employeeId, only.employeeId) : undefined,
        notExists(
          db
            .select()
            .from(punchOut)
            .where(
              and(
                eq(punchOut.shiftId, punches.shiftId),
                eq(punchOut.employeeId, punches.employeeId),
                eq(punchOut.kind, 'out'),
              ),
            ),
        ),
      ),
    )

/** The punch-out is set to the end of the shift; its source marks it as needing review. */
export async function autoPunchOut(context: JobContext): Promise<void> {
  const now = context.clock.now().getTime()
  const rules = await loadRulebook(context.db)
  const due = (await findOpen(context.db, now)).filter(
    (row) => now >= shiftDeadlines(toShift(row), rules).autoOutAt,
  )
  await forEachItem(context, due, async ({ id: shiftId, employeeId }) => {
    const added = await context.db.transaction(async (transaction) => {
      await lockScheduleRows(transaction, { employeeIds: [employeeId], shiftIds: [shiftId] })
      const [row] = await findOpen(transaction, now, { shiftId, employeeId })
      if (!row) return false
      const inserted = await transaction
        .insert(punches)
        .values({
          id: crypto.randomUUID(),
          shiftId,
          employeeId,
          kind: 'out',
          at: row.endsAt,
          source: 'auto',
          earlyApproved: false,
          createdAt: now,
          requestId: currentRequestId(),
        })
        .onConflictDoNothing()
        .returning({ id: punches.id })
      return inserted.length > 0
    })
    if (added) context.logger.info({ shiftId }, 'punch-out added automatically')
  })
}
