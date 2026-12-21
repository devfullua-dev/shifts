import type { PayslipView } from '@shifts/contracts'
import {
  assignments,
  holidays,
  noShows,
  payCorrections,
  payPeriods,
  payslipLines,
  payslips,
  points,
  rates,
  shifts,
  users,
  type Executor,
} from '@shifts/db'
import {
  calculatePay,
  dayStart,
  localDate,
  deductBreak,
  monthDates,
  paidInterval,
  weekStart,
  addDays,
  type PointPay,
  type WorkedInterval,
} from '@shifts/domain'
import { and, asc, eq, gte, inArray, lt } from 'drizzle-orm'
import { punchesInForce } from '../attendance/punches.js'
import { dayMs } from '../shared/durations.js'
import { loadRulebook, loadShifts } from '../shared/load.js'

/** Instants that surely hold the month in any zone of the network, from its first Monday. */
const spanOf = (month: string) => {
  const { first, last } = monthDates(month)
  return {
    from: dayStart(weekStart(first), 'Europe/Kyiv') - dayMs,
    to: dayStart(addDays(last, 1), 'Europe/Warsaw') + dayMs,
  }
}

/** Who has a shift of the point, held or worked, around the month. */
export async function workersOf(db: Executor, pointId: string, month: string): Promise<string[]> {
  const { from, to } = spanOf(month)
  const here = and(eq(shifts.pointId, pointId), gte(shifts.startsAt, from), lt(shifts.startsAt, to))
  const held = await db
    .select({ id: assignments.employeeId })
    .from(assignments)
    .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
    .where(here)
  // Somebody marked absent may get a correction that says they did come.
  const missed = await db
    .select({ id: noShows.employeeId })
    .from(noShows)
    .innerJoin(shifts, eq(shifts.id, noShows.shiftId))
    .where(here)
  return [...new Set([...held, ...missed].map((row) => row.id))].sort()
}

/** Paid intervals of the employee at every point, as overtime counts them together. */
export async function workedBy(
  db: Executor,
  employeeId: string,
  month: string,
): Promise<{ worked: WorkedInterval[]; unfinished: WorkedInterval['shiftId'][] }> {
  const { from, to } = spanOf(month)
  const held = await db
    .select({ id: assignments.shiftId })
    .from(assignments)
    .where(eq(assignments.employeeId, employeeId))
  const missed = await db
    .select({ id: noShows.shiftId })
    .from(noShows)
    .where(eq(noShows.employeeId, employeeId))
  const ids = [...held, ...missed].map((row) => row.id)
  const span = ids.length
    ? await loadShifts(
        db,
        and(inArray(shifts.id, ids), gte(shifts.startsAt, from), lt(shifts.startsAt, to)),
      )
    : []
  const journal = await punchesInForce(
    db,
    span.map((shift) => shift.id),
  )
  const { first, last } = monthDates(month)
  const rules = await loadRulebook(db)
  const worked: WorkedInterval[] = []
  const unfinished: string[] = []
  for (const shift of span) {
    const arrived = journal.of(shift.id, employeeId, 'in')
    const left = journal.of(shift.id, employeeId, 'out')
    // The span reaches into the neighbours of the month for the weeks of overtime; only the shifts
    // that begin in the month itself keep it from closing.
    const day = localDate(shift.start, shift.zone)
    if (arrived && !left && day >= first && day <= last) unfinished.push(shift.id)
    const paid = paidInterval(shift, {
      ...(arrived && { in: arrived.at }),
      ...(left && { out: left.at }),
      earlyApproved: arrived?.earlyApproved ?? false,
    })
    const { id, pointId, country, zone, position } = shift
    if (!paid) continue
    for (const part of deductBreak(shift, paid, rules, journal.of(shift.id, employeeId, 'break')?.at).parts) {
      worked.push({ shiftId: id, pointId, country, zone, position, ...part })
    }
  }
  return { worked, unfinished }
}

export async function payOf(db: Executor, employeeId: string, month: string): Promise<PointPay[]> {
  const { worked } = await workedBy(db, employeeId, month)
  const paidAt = await db.select().from(rates).where(eq(rates.employeeId, employeeId))
  const days = await db.select().from(holidays)
  return calculatePay({
    worked,
    rates: paidAt,
    holidays: new Set(days.map((day) => `${day.country}:${day.date}` as const)),
    rules: await loadRulebook(db),
    month,
  })
}

export async function periodOf(db: Executor, pointId: string, month: string) {
  const [period] = await db
    .select()
    .from(payPeriods)
    .where(and(eq(payPeriods.pointId, pointId), eq(payPeriods.month, month)))
  return period
}

const totalOf = (lines: PayslipView['lines']): number =>
  lines.reduce((sum, line) => sum + line.amount, 0)

/** The payslip of an open month: today's calculation and the corrections it carries. */
async function openPayslip(db: Executor, pointId: string, month: string, employeeId: string) {
  const period = await periodOf(db, pointId, month)
  const corrections = period
    ? await db
        .select()
        .from(payCorrections)
        .where(
          and(eq(payCorrections.periodId, period.id), eq(payCorrections.employeeId, employeeId)),
        )
        .orderBy(asc(payCorrections.createdAt), asc(payCorrections.id))
    : []
  const own = (await payOf(db, employeeId, month)).find((item) => item.pointId === pointId)
  return [
    ...(own?.lines.map((line) => ({ ...line, correctionId: null })) ?? []),
    ...corrections.map((item) => ({
      category: 'correction' as const,
      minutes: 0,
      amount: item.amount,
      correctionId: item.id,
    })),
  ]
}

/** A closed month is read from its snapshot and never calculated again. */
async function frozenPayslips(db: Executor, periodId: string) {
  const sheets = await db.select().from(payslips).where(eq(payslips.periodId, periodId))
  const lines =
    sheets.length === 0
      ? []
      : await db
          .select()
          .from(payslipLines)
          .where(
            inArray(
              payslipLines.payslipId,
              sheets.map((sheet) => sheet.id),
            ),
          )
          .orderBy(asc(payslipLines.position))
  return new Map(
    sheets.map((sheet) => [
      sheet.employeeId,
      lines
        .filter((line) => line.payslipId === sheet.id)
        .map(({ category, minutes, amount, correctionId }) => ({
          category,
          minutes,
          amount,
          correctionId,
        })),
    ]),
  )
}

/** Payslips of a point and month, one at a time, so that an export can stream them. */
export async function* payslipsOf(
  db: Executor,
  pointId: string,
  month: string,
): AsyncGenerator<PayslipView> {
  const period = await periodOf(db, pointId, month)
  const frozen = period?.closedAt ? await frozenPayslips(db, period.id) : undefined
  const corrected = period
    ? await db
        .select({ id: payCorrections.employeeId })
        .from(payCorrections)
        .where(eq(payCorrections.periodId, period.id))
    : []
  const ids = frozen
    ? [...frozen.keys()]
    : [...new Set([...(await workersOf(db, pointId, month)), ...corrected.map((row) => row.id)])]
  if (ids.length === 0) return
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, ids))
    .orderBy(asc(users.name))
  for (const employee of people) {
    const lines = frozen?.get(employee.id) ?? (await openPayslip(db, pointId, month, employee.id))
    if (lines.length > 0) yield { employee, lines, total: totalOf(lines) }
  }
}

export const pointById = async (db: Executor, pointId: string) => {
  const [point] = await db.select().from(points).where(eq(points.id, pointId))
  return point
}
