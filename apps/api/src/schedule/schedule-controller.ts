import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, type RouteInput } from '@shifts/contracts'
import { assignments, shifts, weeks } from '@shifts/db'
import { and, eq, gt, inArray, isNull } from 'drizzle-orm'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint, IdempotencyKey, Input } from '../http/endpoint.js'
import { depsToken, nowOf, type Deps } from '../shared/deps.js'
import { dayMs } from '../shared/durations.js'
import { once } from '../shared/once.js'
import { viewShifts } from '../shared/views.js'
import { claimShift } from './claim.js'
import { openShiftsFor } from './open.js'

const weekMs = 7 * dayMs

@Controller()
export class ScheduleController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  @Endpoint(apiRoutes.myShifts)
  async myShifts(@CurrentUser() user: SessionUser) {
    const { db } = this.deps
    const mine = db
      .select({ id: assignments.shiftId })
      .from(assignments)
      .where(eq(assignments.employeeId, user.id))
    const published = db.select({ id: weeks.id }).from(weeks).where(eq(weeks.status, 'published'))
    return {
      shifts: await viewShifts(
        db,
        and(
          inArray(shifts.id, mine),
          inArray(shifts.weekId, published),
          isNull(shifts.cancelledAt),
          gt(shifts.endsAt, nowOf(this.deps) - weekMs),
        ),
      ),
    }
  }

  @Endpoint(apiRoutes.openShifts)
  async openShifts(@CurrentUser() user: SessionUser) {
    return { shifts: await openShiftsFor(this.deps.db, user.id, nowOf(this.deps)) }
  }

  @Endpoint(apiRoutes.claimShift)
  claimShift(
    @Input() input: RouteInput<typeof apiRoutes.claimShift>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const now = nowOf(this.deps)
    const attempt = { userId: user.id, key, route: 'claimShift', input, now }
    return once(this.deps.db, attempt, (tx) => claimShift(tx, user.id, input.params.shiftId, now))
  }
}
