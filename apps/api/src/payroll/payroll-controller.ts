import { Controller, Inject } from '@nestjs/common'
import { apiRoutes, type PeriodDetail, type PeriodView, type RouteInput } from '@shifts/contracts'
import { payPeriods, points, shifts, weeks, type Executor } from '@shifts/db'
import { localDate } from '@shifts/domain'
import { asc, eq } from 'drizzle-orm'
import { CurrentUser } from '../auth/auth-guard.js'
import type { SessionUser } from '../auth/session.js'
import { Endpoint, IdempotencyKey, Input } from '../http/endpoint.js'
import { ProblemError } from '../http/problem.js'
import { depsToken, nowOf, type Deps } from '../shared/deps.js'
import { once } from '../shared/once.js'
import { isoOf } from '../shared/views.js'
import { payslipsOf, periodOf, pointById } from './calculate.js'
import { closePeriod } from './close.js'
import { payslipCsv } from './csv.js'

const statusOf = (closedAt: number | null | undefined) =>
  ({
    status: typeof closedAt === 'number' ? 'closed' : 'open',
    closedAt: typeof closedAt === 'number' ? isoOf(closedAt) : null,
  }) as const

/** Months in which a point has a published week or a period row, up to the current one. */
async function listPeriods(db: Executor, now: number): Promise<PeriodView[]> {
  const places = await db.select().from(points).orderBy(asc(points.code))
  const worked = await db
    .selectDistinct({ pointId: shifts.pointId, startsAt: shifts.startsAt })
    .from(shifts)
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(eq(weeks.status, 'published'))
  const rows = await db.select().from(payPeriods)
  return places.flatMap((point) => {
    const current = localDate(now, point.timeZone).slice(0, 7)
    const months = new Set([
      ...worked
        .filter((row) => row.pointId === point.id)
        .map((row) => localDate(row.startsAt, point.timeZone).slice(0, 7))
        .filter((month) => month <= current),
      ...rows.filter((row) => row.pointId === point.id).map((row) => row.month),
    ])
    return [...months].sort().map((month) => ({
      pointId: point.id,
      pointName: point.name,
      month,
      ...statusOf(rows.find((row) => row.pointId === point.id && row.month === month)?.closedAt),
    }))
  })
}

async function detailOf(db: Executor, pointId: string, month: string): Promise<PeriodDetail> {
  const point = await pointById(db, pointId)
  if (!point) throw new ProblemError('not_found')
  const payslips = []
  for await (const sheet of payslipsOf(db, pointId, month)) payslips.push(sheet)
  return {
    pointId,
    pointName: point.name,
    month,
    currency: point.currency,
    ...statusOf((await periodOf(db, pointId, month))?.closedAt),
    payslips,
  }
}

@Controller()
export class PayrollController {
  constructor(@Inject(depsToken) private readonly deps: Deps) {}

  @Endpoint(apiRoutes.listPeriods)
  async listPeriods() {
    return { periods: await listPeriods(this.deps.db, nowOf(this.deps)) }
  }

  @Endpoint(apiRoutes.getPeriod)
  getPeriod(@Input() { params }: RouteInput<typeof apiRoutes.getPeriod>) {
    return detailOf(this.deps.db, params.pointId, params.month)
  }

  @Endpoint(apiRoutes.closePeriod)
  closePeriod(
    @Input() input: RouteInput<typeof apiRoutes.closePeriod>,
    @CurrentUser() user: SessionUser,
    @IdempotencyKey() key: string | undefined,
  ) {
    const now = nowOf(this.deps)
    const { pointId, month } = input.params
    const attempt = { userId: user.id, key, route: 'closePeriod', input, now }
    return once(this.deps.db, attempt, async (tx) => {
      await closePeriod(tx, { pointId, month, userId: user.id, now })
      return detailOf(tx, pointId, month)
    })
  }

  @Endpoint(apiRoutes.exportPeriod)
  async exportPeriod(@Input() { params }: RouteInput<typeof apiRoutes.exportPeriod>) {
    const { db } = this.deps
    const point = await pointById(db, params.pointId)
    if (!point) throw new ProblemError('not_found')
    return payslipCsv(payslipsOf(db, params.pointId, params.month), point.currency)
  }
}
