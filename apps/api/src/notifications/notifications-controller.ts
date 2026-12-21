import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, notificationTypeSchema } from '@shifts/contracts'
import { notifications, shifts } from '@shifts/db'
import { desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint } from '../http/endpoint.js'
import { depsToken, type Deps } from '../shared/deps.js'
import { isoOf, viewShifts } from '../shared/views.js'

/** What the payloads of `api` and `worker` may name. */
const payloadSchema = z.object({
  shiftId: z.guid().optional(),
  shiftIds: z.array(z.guid()).optional(),
  swapId: z.guid().optional(),
})

const shiftIdsOf = (payload: unknown): string[] => {
  const { shiftId, shiftIds = [] } = payloadSchema.parse(payload)
  return shiftId === undefined ? shiftIds : [shiftId, ...shiftIds]
}

@Controller()
export class NotificationsController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  @Endpoint(apiRoutes.listNotifications)
  async listNotifications(@CurrentUser() user: SessionUser) {
    const { db } = this.deps
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt), notifications.id)
      .limit(100)
    const named = rows.flatMap((row) => shiftIdsOf(row.payload))
    const views = named.length > 0 ? await viewShifts(db, inArray(shifts.id, named)) : []
    return {
      notifications: rows.map((row) => ({
        id: row.id,
        type: notificationTypeSchema.parse(row.kind),
        createdAt: isoOf(row.createdAt),
        shifts: views.filter((view) => shiftIdsOf(row.payload).includes(view.id)),
      })),
    }
  }
}
