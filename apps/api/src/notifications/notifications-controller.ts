import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, notificationTypeSchema, type RouteInput } from '@shifts/contracts'
import { notifications, shifts, type Database } from '@shifts/db'
import { and, desc, eq, gt, inArray, lt, or } from 'drizzle-orm'
import { z } from 'zod'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint, Input } from '../http/endpoint.js'
import { ProblemError } from '../http/problem.js'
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

/** Everything that stands before the given one in the list, which is newest first. */
async function newerThan(db: Database, userId: string, id: string) {
  const [seen] = await db
    .select({ at: notifications.createdAt })
    .from(notifications)
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
  if (!seen) throw new ProblemError('not_found')
  return or(
    gt(notifications.createdAt, seen.at),
    and(eq(notifications.createdAt, seen.at), lt(notifications.id, id)),
  )
}

@Controller()
export class NotificationsController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  @Endpoint(apiRoutes.listNotifications)
  async listNotifications(
    @Input() { query }: RouteInput<typeof apiRoutes.listNotifications>,
    @CurrentUser() user: SessionUser,
  ) {
    const { db } = this.deps
    const newer = query.after === undefined ? undefined : await newerThan(db, user.id, query.after)
    const rows = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), newer))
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
