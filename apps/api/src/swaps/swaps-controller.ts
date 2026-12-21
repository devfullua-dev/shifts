import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, type RouteInput } from '@shifts/contracts'
import {
  employeePoints,
  shifts,
  swaps,
  users,
  type Database,
  type Transaction,
} from '@shifts/db'
import { and, asc, eq, inArray, isNull, ne, or } from 'drizzle-orm'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint, IdempotencyKey, Input } from '../http/endpoint.js'
import { managedPoint } from '../manager/week-data.js'
import { depsToken, nowOf, type Deps } from '../shared/deps.js'
import { fittingShifts } from '../shared/fit.js'
import { loadRulebook, loadShifts } from '../shared/load.js'
import { once } from '../shared/once.js'
import { acceptSwap, cancelSwap, decideSwap, offerSwap } from './change.js'
import { viewSwaps } from './views.js'

/** People who work at any point of the employee. */
export async function colleaguesOf(db: Database, employeeId: string) {
  const mine = db
    .select({ id: employeePoints.pointId })
    .from(employeePoints)
    .where(eq(employeePoints.employeeId, employeeId))
  const around = db
    .select({ id: employeePoints.employeeId })
    .from(employeePoints)
    .where(inArray(employeePoints.pointId, mine))
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(inArray(users.id, around), ne(users.id, employeeId)))
    .orderBy(asc(users.name))
}

@Controller()
export class SwapsController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  private change(
    user: SessionUser,
    request: { key?: string | undefined; route: string; input: unknown },
    run: (tx: Transaction, now: number) => Promise<string>,
  ) {
    const now = nowOf(this.deps)
    return once(this.deps.db, { userId: user.id, now, key: request.key, ...request }, async (tx) => {
      const id = await run(tx, now)
      const [view] = await viewSwaps(tx, eq(swaps.id, id))
      return view!
    })
  }

  @Endpoint(apiRoutes.listSwaps)
  async listSwaps(@CurrentUser() user: SessionUser) {
    const { db } = this.deps
    const colleagues = await colleaguesOf(db, user.id)
    const around = colleagues.map((item) => item.id)
    const offered = await db
      .select({ id: swaps.id, shiftId: swaps.shiftId })
      .from(swaps)
      .where(
        and(
          isNull(swaps.toEmployeeId),
          eq(swaps.status, 'offered'),
          inArray(swaps.fromEmployeeId, around.length > 0 ? around : [user.id]),
          ne(swaps.fromEmployeeId, user.id),
        ),
      )
    // Like a free shift, an offer to everybody is shown to those who could take it.
    const fits = new Set(
      offered.length > 0
        ? await fittingShifts(
            db,
            user.id,
            await loadShifts(
              db,
              inArray(
                shifts.id,
                offered.map((row) => row.shiftId),
              ),
            ),
            await loadRulebook(db),
          )
        : [],
    )
    const takeable = offered.filter((row) => fits.has(row.shiftId)).map((row) => row.id)
    return {
      incoming: await viewSwaps(
        db,
        or(eq(swaps.toEmployeeId, user.id), takeable.length > 0 ? inArray(swaps.id, takeable) : undefined),
      ),
      outgoing: await viewSwaps(db, eq(swaps.fromEmployeeId, user.id)),
      colleagues,
    }
  }

  @Endpoint(apiRoutes.offerSwap)
  offerSwap(
    @Input() input: RouteInput<typeof apiRoutes.offerSwap>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    return this.change(user, { key, route: 'offerSwap', input }, (tx, now) =>
      offerSwap(tx, user.id, input.body, now),
    )
  }

  @Endpoint(apiRoutes.acceptSwap)
  acceptSwap(
    @Input() input: RouteInput<typeof apiRoutes.acceptSwap>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { swapId } = input.params
    return this.change(user, { key, route: 'acceptSwap', input }, async (tx, now) => {
      await acceptSwap(tx, user.id, swapId, input.body.returnShiftId, now)
      return swapId
    })
  }

  @Endpoint(apiRoutes.cancelSwap)
  cancelSwap(
    @Input() input: RouteInput<typeof apiRoutes.cancelSwap>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { swapId } = input.params
    return this.change(user, { key, route: 'cancelSwap', input }, async (tx) => {
      await cancelSwap(tx, user.id, swapId)
      return swapId
    })
  }

  @Endpoint(apiRoutes.decideSwap)
  decideSwap(
    @Input() input: RouteInput<typeof apiRoutes.decideSwap>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { pointId, swapId } = input.params
    return this.change(user, { key, route: 'decideSwap', input }, async (tx, now) => {
      const point = await managedPoint(tx, user, pointId)
      await decideSwap({ tx, user, point, now }, swapId, input.body.approve)
      return swapId
    })
  }
}
