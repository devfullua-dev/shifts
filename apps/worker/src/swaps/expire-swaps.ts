import { swaps } from '@shifts/db'
import { and, eq, inArray, lte } from 'drizzle-orm'
import { forEachItem, type JobContext } from '../jobs/context.js'
import { writeNotification } from '../notifications/write-notification.js'

const open = () => inArray(swaps.status, ['offered', 'accepted'])

export async function expireSwaps(context: JobContext): Promise<void> {
  const now = context.clock.now().getTime()
  const due = await context.db
    .select({ id: swaps.id })
    .from(swaps)
    .where(and(open(), lte(swaps.expiresAt, now)))
  await forEachItem(context, due, async ({ id }) => {
    const expired = await context.db.transaction(async (transaction) => {
      const [swap] = await transaction
        .update(swaps)
        .set({ status: 'expired', decidedAt: now })
        .where(and(eq(swaps.id, id), open()))
        .returning()
      if (!swap) return false
      const parties = [swap.fromEmployeeId, swap.toEmployeeId].filter((party) => party !== null)
      for (const userId of parties) {
        await writeNotification(
          transaction,
          { userId, dedupeKey: `swap-expired:${id}:${userId}`, createdAt: now },
          { kind: 'swap_expired', payload: { swapId: id, shiftId: swap.shiftId } },
        )
      }
      return true
    })
    if (expired) context.logger.info({ swapId: id }, 'swap expired')
  })
}
