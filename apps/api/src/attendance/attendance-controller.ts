import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, type RouteInput } from '@shifts/contracts'
import { points, shifts } from '@shifts/db'
import { addDays, dayStart } from '@shifts/domain'
import { and, eq, gte, lt } from 'drizzle-orm'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint, IdempotencyKey, Input } from '../http/endpoint.js'
import { ProblemError } from '../http/problem.js'
import { managedPoint } from '../manager/week-data.js'
import { depsToken, nowOf, type Deps } from '../shared/deps.js'
import { once } from '../shared/once.js'
import { isoOf } from '../shared/views.js'
import { correctAttendance } from './correct.js'
import { addKioskPunch, employeeByPin } from './punches.js'
import { timesheetRows } from './timesheet.js'

@Controller()
export class AttendanceController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  @Endpoint(apiRoutes.getKioskPoint)
  async getKioskPoint(@Input() { params }: RouteInput<typeof apiRoutes.getKioskPoint>) {
    const [point] = await this.deps.db
      .select({ name: points.name, timeZone: points.timeZone })
      .from(points)
      .where(eq(points.id, params.pointId))
    if (!point) throw new ProblemError('not_found')
    return point
  }

  @Endpoint(apiRoutes.kioskPunch)
  async kioskPunch(
    @Input() input: RouteInput<typeof apiRoutes.kioskPunch>,
    @IdempotencyKey() key: string | undefined,
  ) {
    const { pointId } = input.params
    const { pin, punch } = input.body
    const now = nowOf(this.deps)
    const employee = await employeeByPin(this.deps.db, pointId, pin)
    // The PIN is a secret: it is not part of what the key is compared by.
    const attempt = { userId: employee.id, key, route: 'kioskPunch', input: [pointId, punch], now }
    return once(this.deps.db, attempt, async (tx) => {
      await addKioskPunch(tx, { pointId, employeeId: employee.id, kind: punch, now })
      return { employeeName: employee.name, punch, at: isoOf(now) }
    })
  }

  @Endpoint(apiRoutes.getTimesheet)
  async getTimesheet(
    @Input() { params, query }: RouteInput<typeof apiRoutes.getTimesheet>,
    @CurrentUser() user: SessionUser,
  ) {
    const { db } = this.deps
    const point = await managedPoint(db, user, params.pointId)
    const range = and(
      eq(shifts.pointId, point.id),
      gte(shifts.startsAt, dayStart(query.from, point.zone)),
      lt(shifts.startsAt, dayStart(addDays(query.to, 1), point.zone)),
    )
    return { rows: await timesheetRows(db, range) }
  }

  @Endpoint(apiRoutes.correctAttendance)
  correctAttendance(
    @Input() input: RouteInput<typeof apiRoutes.correctAttendance>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const now = nowOf(this.deps)
    const attempt = { userId: user.id, key, route: 'correctAttendance', input, now }
    return once(this.deps.db, attempt, async (tx) => {
      const point = await managedPoint(tx, user, input.params.pointId)
      await correctAttendance({ tx, user, point, now }, input.body)
      const [row] = await timesheetRows(tx, eq(shifts.id, input.body.shiftId))
      return row!
    })
  }
}
