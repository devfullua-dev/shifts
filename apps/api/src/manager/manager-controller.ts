import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, type RouteInput } from '@shifts/contracts'
import { scheduleChanges, shifts, users, weeks, type Transaction } from '@shifts/db'
import { and, asc, eq } from 'drizzle-orm'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint, IdempotencyKey, Input } from '../http/endpoint.js'
import { depsToken, nowOf, type Deps } from '../shared/deps.js'
import { spawnFreeShiftsJob } from '../shared/notify.js'
import { once } from '../shared/once.js'
import { isoOf, viewShifts } from '../shared/views.js'
import { confirmOvertime, fillWeek, publishWeek, standingViolations } from './publish.js'
import { createShift, deleteShift, updateShift, type Change } from './shifts.js'
import { managedPoint } from './week-data.js'
import { weekView } from './week-view.js'

interface Request {
  user: SessionUser
  pointId: string
  key?: string | undefined
  route: string
  input: unknown
}

@Controller()
export class ManagerController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  /** Every change of a manager: own point, one transaction, once per key. */
  private async change<T>(request: Request, run: (change: Change) => Promise<T>): Promise<T> {
    const { user, pointId, key, route, input } = request
    const now = nowOf(this.deps)
    const attempt = { userId: user.id, key, route, input, now }
    const result = await once(this.deps.db, attempt, async (tx: Transaction) => {
      const point = await managedPoint(tx, user, pointId)
      return run({ tx, user, point, now })
    })
    await spawnFreeShiftsJob(this.deps)
    return result
  }

  @Endpoint(apiRoutes.getWeek)
  async getWeek(
    @Input() { params }: RouteInput<typeof apiRoutes.getWeek>,
    @CurrentUser() user: SessionUser,
  ) {
    const point = await managedPoint(this.deps.db, user, params.pointId)
    return weekView(this.deps.db, point, params.weekStart)
  }

  @Endpoint(apiRoutes.createShift)
  createShift(
    @Input() input: RouteInput<typeof apiRoutes.createShift>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { pointId, weekStart } = input.params
    const request = { user, pointId, key, route: 'createShift', input }
    return this.change(request, async (change) => {
      await createShift(change, weekStart, input.body)
      return weekView(change.tx, change.point, weekStart)
    })
  }

  @Endpoint(apiRoutes.updateShift)
  updateShift(
    @Input() input: RouteInput<typeof apiRoutes.updateShift>,
    @CurrentUser() user: SessionUser,
  ) {
    const { pointId, shiftId } = input.params
    return this.change({ user, pointId, route: 'updateShift', input }, async (change) => {
      await updateShift(change, shiftId, input.body)
      const [view] = await viewShifts(change.tx, eq(shifts.id, shiftId))
      return view!
    })
  }

  @Endpoint(apiRoutes.deleteShift)
  deleteShift(
    @Input() input: RouteInput<typeof apiRoutes.deleteShift>,
    @CurrentUser() user: SessionUser,
  ) {
    const { pointId, shiftId } = input.params
    return this.change({ user, pointId, route: 'deleteShift', input }, async (change) => {
      await deleteShift(change, shiftId)
      return {}
    })
  }

  @Endpoint(apiRoutes.fillWeek)
  fillWeek(
    @Input() input: RouteInput<typeof apiRoutes.fillWeek>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { pointId, weekStart } = input.params
    return this.change({ user, pointId, key, route: 'fillWeek', input }, async (change) => {
      await fillWeek(change, weekStart)
      return weekView(change.tx, change.point, weekStart)
    })
  }

  @Endpoint(apiRoutes.publishWeek)
  publishWeek(
    @Input() input: RouteInput<typeof apiRoutes.publishWeek>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { pointId, weekStart } = input.params
    return this.change({ user, pointId, key, route: 'publishWeek', input }, async (change) => {
      await publishWeek(change, weekStart)
      return weekView(change.tx, change.point, weekStart)
    })
  }

  @Endpoint(apiRoutes.confirmOvertime)
  confirmOvertime(
    @Input() input: RouteInput<typeof apiRoutes.confirmOvertime>,
    @CurrentUser() user: SessionUser,
  ) {
    const { pointId, weekStart } = input.params
    return this.change({ user, pointId, route: 'confirmOvertime', input }, async (change) => {
      await confirmOvertime(change, weekStart, input.body)
      return weekView(change.tx, change.point, weekStart)
    })
  }

  @Endpoint(apiRoutes.listViolations)
  async listViolations(
    @Input() { params }: RouteInput<typeof apiRoutes.listViolations>,
    @CurrentUser() user: SessionUser,
  ) {
    const point = await managedPoint(this.deps.db, user, params.pointId)
    const now = nowOf(this.deps)
    return this.deps.db.transaction(async (tx) => ({
      violations: await standingViolations({ tx, user, point, now }),
    }))
  }

  @Endpoint(apiRoutes.listChanges)
  async listChanges(
    @Input() { params }: RouteInput<typeof apiRoutes.listChanges>,
    @CurrentUser() user: SessionUser,
  ) {
    const { db } = this.deps
    await managedPoint(db, user, params.pointId)
    const rows = await db
      .select({ change: scheduleChanges, name: users.name })
      .from(scheduleChanges)
      .innerJoin(weeks, eq(weeks.id, scheduleChanges.weekId))
      .innerJoin(users, eq(users.id, scheduleChanges.actorId))
      .where(and(eq(weeks.pointId, params.pointId), eq(weeks.weekStart, params.weekStart)))
      .orderBy(asc(scheduleChanges.createdAt), asc(scheduleChanges.id))
    return {
      changes: rows.map(({ change, name }) => ({
        at: isoOf(change.createdAt),
        by: { id: change.actorId, name },
        action: change.action,
        shiftId: change.shiftId,
      })),
    }
  }
}
