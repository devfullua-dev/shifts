import type { PunchKind } from '@shifts/contracts'
import {
  assignments,
  currentRequestId,
  employeePoints,
  employees,
  hashPin,
  punches,
  shifts,
  users,
  weeks,
  type Executor,
  type Transaction,
  lockScheduleRows,
} from '@shifts/db'
import { shiftDeadlines } from '@shifts/domain'
import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { ProblemError } from '../http/problem.js'
import { loadRulebook, loadShifts } from '../shared/load.js'

export type Punch = typeof punches.$inferSelect

const keyOf = (punch: { shiftId: string; employeeId: string; kind: PunchKind }): string =>
  `${punch.shiftId}:${punch.employeeId}:${punch.kind}`

/** The journal only grows: the row in force is the latest one of its shift, person and kind. */
export async function punchesInForce(db: Executor, shiftIds: readonly string[]) {
  const rows =
    shiftIds.length === 0
      ? []
      : await db
          .select()
          .from(punches)
          .where(inArray(punches.shiftId, [...shiftIds]))
          .orderBy(asc(punches.seq))
  const inForce = new Map(rows.map((row) => [keyOf(row), row]))
  return {
    all: rows,
    of: (shiftId: string, employeeId: string, kind: PunchKind): Punch | undefined =>
      inForce.get(keyOf({ shiftId, employeeId, kind })),
  }
}

/** A PIN alone names the employee; one of another point is as wrong as an unknown one. */
export async function employeeByPin(db: Executor, pointId: string, pin: string) {
  const [found] = await db
    .select({ id: employees.id, name: users.name })
    .from(employees)
    .innerJoin(users, eq(users.id, employees.id))
    .innerJoin(employeePoints, eq(employeePoints.employeeId, employees.id))
    .where(and(eq(employees.pinHash, hashPin(pin)), eq(employeePoints.pointId, pointId)))
  if (!found) throw new ProblemError('invalid_pin')
  return found
}

/** Records an arrival or a departure at the server's time on the shift that awaits it. */
export async function addKioskPunch(
  tx: Transaction,
  {
    pointId,
    employeeId,
    kind,
    now,
  }: { pointId: string; employeeId: string; kind: PunchKind; now: number },
): Promise<void> {
  await lockScheduleRows(tx, { employeeIds: [employeeId] })
  const mine = await tx
    .select({ id: assignments.shiftId })
    .from(assignments)
    .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(
      and(
        eq(assignments.employeeId, employeeId),
        eq(shifts.pointId, pointId),
        eq(weeks.status, 'published'),
        isNull(shifts.cancelledAt),
      ),
    )
  const ids = mine.map((row) => row.id)
  const held = ids.length === 0 ? [] : await loadShifts(tx, inArray(shifts.id, ids))
  const rulebook = await loadRulebook(tx)
  const journal = await punchesInForce(tx, ids)
  const awaiting = held
    .filter((shift) => {
      const { punchInFrom, autoOutAt } = shiftDeadlines(shift, rulebook)
      const arrived = journal.of(shift.id, employeeId, 'in') !== undefined
      const left = journal.of(shift.id, employeeId, 'out') !== undefined
      if (kind === 'in') return !arrived && !left && now >= punchInFrom && now < shift.end
      if (kind === 'out') return arrived && !left && now < autoOutAt
      const marked = journal.of(shift.id, employeeId, 'break') !== undefined
      return arrived && !left && !marked && now < shift.end
    })
    .sort((a, b) => a.start - b.start)
  // Arriving goes to the nearest shift, leaving to the latest one still open.
  const shift = kind === 'in' ? awaiting[0] : awaiting.at(-1)
  if (!shift) throw new ProblemError('punch_not_allowed')
  await lockScheduleRows(tx, { shiftIds: [shift.id] })
  await tx.insert(punches).values({
    id: randomUUID(),
    shiftId: shift.id,
    employeeId,
    kind,
    at: now,
    source: 'kiosk',
    earlyApproved: false,
    createdAt: now,
    requestId: currentRequestId(),
  })
}
