import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, type RouteInput } from '@shifts/contracts'
import { employeePoints, swaps, shifts, timeOff, type Transaction } from '@shifts/db'
import { localDate } from '@shifts/domain'
import { and, eq, inArray } from 'drizzle-orm'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint, IdempotencyKey, Input } from '../http/endpoint.js'
import { ProblemError } from '../http/problem.js'
import { managedPoint } from '../manager/week-data.js'
import { depsToken, nowOf, type Deps } from '../shared/deps.js'
import { spawnFreeShiftsJob } from '../shared/notify.js'
import { once } from '../shared/once.js'
import { viewSwaps } from '../swaps/views.js'
import { decideTimeOff, requestTimeOff, viewTimeOff } from './change.js'

@Controller()
export class TimeOffController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  @Endpoint(apiRoutes.listTimeOff)
  async listTimeOff(@CurrentUser() user: SessionUser) {
    return { requests: await viewTimeOff(this.deps.db, eq(timeOff.employeeId, user.id)) }
  }

  @Endpoint(apiRoutes.requestTimeOff)
  requestTimeOff(
    @Input() input: RouteInput<typeof apiRoutes.requestTimeOff>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const now = nowOf(this.deps)
    const attempt = { userId: user.id, key, route: 'requestTimeOff', input, now }
    return once(this.deps.db, attempt, async (tx) => {
      // Both zones of the network are east of UTC, so this is never later than their today.
      if (input.body.from < localDate(now, 'Europe/Warsaw')) {
        throw new ProblemError('validation', {
          fields: [{ path: 'body.from', message: 'is in the past' }],
        })
      }
      const id = await requestTimeOff(tx, user.id, input.body, now)
      return this.one(tx, id)
    })
  }

  private async one(tx: Transaction, id: string) {
    const [view] = await viewTimeOff(tx, eq(timeOff.id, id))
    return view!
  }

  @Endpoint(apiRoutes.decideTimeOff)
  async decideTimeOff(
    @Input() input: RouteInput<typeof apiRoutes.decideTimeOff>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { pointId, timeOffId } = input.params
    const now = nowOf(this.deps)
    const attempt = { userId: user.id, key, route: 'decideTimeOff', input, now }
    const result = await once(this.deps.db, attempt, async (tx) => {
      const point = await managedPoint(tx, user, pointId)
      await decideTimeOff({ tx, user, point, now }, timeOffId, input.body.approve)
      return this.one(tx, timeOffId)
    })
    await spawnFreeShiftsJob(this.deps)
    return result
  }

  /** What waits for the manager: agreed swaps and time off of the point's people. */
  @Endpoint(apiRoutes.listRequests)
  async listRequests(
    @Input() { params }: RouteInput<typeof apiRoutes.listRequests>,
    @CurrentUser() user: SessionUser,
  ) {
    const { db } = this.deps
    await managedPoint(db, user, params.pointId)
    const here = db.select({ id: shifts.id }).from(shifts).where(eq(shifts.pointId, params.pointId))
    const staff = db
      .select({ id: employeePoints.employeeId })
      .from(employeePoints)
      .where(eq(employeePoints.pointId, params.pointId))
    return {
      swaps: await viewSwaps(db, and(eq(swaps.status, 'accepted'), inArray(swaps.shiftId, here))),
      timeOff: await viewTimeOff(
        db,
        and(eq(timeOff.status, 'pending'), inArray(timeOff.employeeId, staff)),
      ),
    }
  }
}
