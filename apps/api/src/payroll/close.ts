import {
  payCorrections,
  payPeriods,
  payslipLines,
  payslips,
  type Executor,
  type Transaction,
} from '@shifts/db'
import { lockScheduleRows } from '@shifts/db'
import { addDays, correctionAmount, dayStart, monthDates, type PointPay } from '@shifts/domain'
import { and, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { ProblemError } from '../http/problem.js'
import {  } from '../shared/load.js'
import { payOf, payslipsOf, periodOf, pointById, workedBy, workersOf } from './calculate.js'

export const nextMonth = (month: string): string =>
  addDays(monthDates(month).last, 1).slice(0, 7)

/** The period row, made when first needed, locked against closing and corrections alike. */
export async function lockPeriod(db: Executor, pointId: string, month: string) {
  await db
    .insert(payPeriods)
    .values({ id: randomUUID(), pointId, month })
    .onConflictDoNothing()
  const [period] = await db
    .select()
    .from(payPeriods)
    .where(and(eq(payPeriods.pointId, pointId), eq(payPeriods.month, month)))
    .for('update')
  return period!
}

/** Freezes every payslip of a finished month in one transaction. */
export async function closePeriod(
  tx: Transaction,
  { pointId, month, userId, now }: { pointId: string; month: string; userId: string; now: number },
): Promise<void> {
  const point = await pointById(tx, pointId)
  if (!point) throw new ProblemError('not_found')
  if (now < dayStart(addDays(monthDates(month).last, 1), point.timeZone)) {
    throw new ProblemError('period_not_finished')
  }
  const workers = await workersOf(tx, pointId, month)
  // Employees before the period, the same order as a correction takes them (ADR 0007).
  await lockScheduleRows(tx, { employeeIds: workers })
  const period = await lockPeriod(tx, pointId, month)
  if (period.closedAt !== null) throw new ProblemError('period_closed')
  for (const employeeId of workers) {
    const { unfinished } = await workedBy(tx, employeeId, month)
    if (unfinished.length > 0) throw new ProblemError('period_not_finished')
  }
  for await (const sheet of payslipsOf(tx, pointId, month)) {
    const id = randomUUID()
    await tx
      .insert(payslips)
      .values({ id, periodId: period.id, employeeId: sheet.employee.id, snapshotVersion: 1 })
    await tx
      .insert(payslipLines)
      .values(sheet.lines.map((line, position) => ({ ...line, payslipId: id, position })))
  }
  await tx
    .update(payPeriods)
    .set({ closedAt: now, closedBy: userId })
    .where(eq(payPeriods.id, period.id))
}

const linesAt = (pay: PointPay[], pointIds: ReadonlySet<string>) =>
  pay.filter((item) => pointIds.has(item.pointId)).flatMap((item) => item.lines)

/**
 * A closed payslip never changes. What a new timesheet record makes different goes as one
 * correction into the first open month of the point where the record was made.
 */
export async function carryCorrections(
  tx: Transaction,
  {
    employeeId,
    pointId,
    punchId,
    months,
    now,
  }: { employeeId: string; pointId: string; punchId: string; months: string[]; now: number },
): Promise<void> {
  for (const month of months) {
    const closed = new Set<string>()
    const frozen = []
    const issued: number[] = []
    const pay = await payOf(tx, employeeId, month)
    for (const id of new Set([pointId, ...pay.map((item) => item.pointId)])) {
      const period = await periodOf(tx, id, month)
      if (!period?.closedAt) continue
      closed.add(id)
      for await (const sheet of payslipsOf(tx, id, month)) {
        if (sheet.employee.id !== employeeId) continue
        frozen.push(...sheet.lines.filter((line) => line.category !== 'correction'))
      }
    }
    if (closed.size === 0) continue
    const before = await tx
      .select({ amount: payCorrections.amount })
      .from(payCorrections)
      .where(
        and(eq(payCorrections.employeeId, employeeId), eq(payCorrections.sourceMonth, month)),
      )
    issued.push(...before.map((row) => row.amount))
    const amount = correctionAmount(frozen, issued, linesAt(pay, closed))
    if (amount === 0) continue
    let target = nextMonth(month)
    let period = await lockPeriod(tx, pointId, target)
    while (period.closedAt !== null) {
      target = nextMonth(target)
      period = await lockPeriod(tx, pointId, target)
    }
    await tx.insert(payCorrections).values({
      id: randomUUID(),
      periodId: period.id,
      employeeId,
      sourceMonth: month,
      punchId,
      amount,
      createdAt: now,
    })
  }
}
