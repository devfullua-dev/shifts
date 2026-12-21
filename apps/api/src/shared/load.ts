import {
  assignments,
  employeePoints,
  employees,
  overtimeApprovals,
  points,
  rates,
  rules,
  shifts,
  timeOff,
  unavailability,
  users,
  type Executor,
} from '@shifts/db'
import {
  checkSchedule,
  createRulebook,
  newViolations,
  type Employee,
  type Rulebook,
  type Shift,
  type Violation,
} from '@shifts/domain'
import type { LocalDate } from '@shifts/contracts'
import { and, eq, gt, inArray, isNull, lt, type SQL } from 'drizzle-orm'

const dayMs = 24 * 60 * 60 * 1000
/** Far enough for seven days in a row and the whole week on both sides. */
const reach = 15 * dayMs

export const loadRulebook = async (db: Executor): Promise<Rulebook> => {
  const rows = await db.select().from(rules)
  return createRulebook(
    rows.map(({ kind, country, validFrom, value }) => ({ kind, country, validFrom, value })),
  )
}

const shiftColumns = {
  id: shifts.id,
  pointId: shifts.pointId,
  position: shifts.position,
  start: shifts.startsAt,
  end: shifts.endsAt,
  country: points.country,
  zone: points.timeZone,
}

/** Shifts that are still on the schedule, as the domain sees them. */
export const loadShifts = (db: Executor, where: SQL | undefined): Promise<Shift[]> =>
  db
    .select(shiftColumns)
    .from(shifts)
    .innerJoin(points, eq(points.id, shifts.pointId))
    .where(and(where, isNull(shifts.cancelledAt)))

export interface Person {
  name: string
  employee: Employee
  shifts: Shift[]
}

export interface LoadScope {
  /** Instants the change touches; neighbouring shifts are loaded around them. */
  from: number
  to: number
  /** The latest local date of the shifts in question: positions are those in force then. */
  date: LocalDate
}

/** Everything `checkSchedule` needs about the employees, from the current rows. */
export async function loadPeople(
  db: Executor,
  ids: readonly string[],
  { from, to, date }: LoadScope,
): Promise<Map<string, Person>> {
  if (ids.length === 0) return new Map()
  const list = [...ids]
  const rows = await db
    .select({
      id: employees.id,
      name: users.name,
      birthDate: employees.birthDate,
      contractMinutes: employees.contractWeekMinutes,
    })
    .from(employees)
    .innerJoin(users, eq(users.id, employees.id))
    .where(inArray(employees.id, list))
  const atPoints = await db
    .select()
    .from(employeePoints)
    .where(inArray(employeePoints.employeeId, list))
  const paid = await db.select().from(rates).where(inArray(rates.employeeId, list))
  const weekly = await db
    .select()
    .from(unavailability)
    .where(inArray(unavailability.employeeId, list))
  const leaves = await db
    .select()
    .from(timeOff)
    .where(and(inArray(timeOff.employeeId, list), eq(timeOff.status, 'approved')))
  const overtime = await db
    .select()
    .from(overtimeApprovals)
    .where(inArray(overtimeApprovals.employeeId, list))
  const held = await db
    .select({ employeeId: assignments.employeeId, shift: shiftColumns })
    .from(assignments)
    .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
    .innerJoin(points, eq(points.id, shifts.pointId))
    .where(
      and(
        inArray(assignments.employeeId, list),
        gt(assignments.endsAt, from - reach),
        lt(assignments.startsAt, to + reach),
      ),
    )
  return new Map(
    rows.map((row) => {
      const mine = <T extends { employeeId: string }>(all: T[]): T[] =>
        all.filter((item) => item.employeeId === row.id)
      const positions = mine(paid).filter((rate) => rate.validFrom <= date)
      const employee: Employee = {
        id: row.id,
        birthDate: row.birthDate,
        contractMinutes: row.contractMinutes,
        positions: [...new Set(positions.map((rate) => rate.position))],
        pointIds: mine(atPoints).map((item) => item.pointId),
        unavailability: mine(weekly),
        leaves: mine(leaves).map((item) => ({ from: item.fromDate, to: item.toDate })),
        overtimeWeeks: mine(overtime).map((item) => item.weekStart),
      }
      const own = mine(held).map((item) => item.shift)
      return [row.id, { name: row.name, employee, shifts: own }]
    }),
  )
}

/** What a change of one person's shifts would break that is not broken now. */
export function brokenBy(
  person: Person,
  change: { remove?: readonly string[]; add?: readonly Shift[] },
  rulebook: Rulebook,
): Violation[] {
  const { employee, shifts: current } = person
  const add = change.add ?? []
  const gone = new Set([...(change.remove ?? []), ...add.map((shift) => shift.id)])
  const next = [...current.filter((shift) => !gone.has(shift.id)), ...add]
  return newViolations(
    checkSchedule(employee, current, rulebook),
    checkSchedule(employee, next, rulebook),
  )
}

/**
 * The one lock order of every flow that changes who works when (ADR 0007): employees by id,
 * then shifts by id. Rules are checked after the locks, on what is current.
 */
export async function lock(
  db: Executor,
  who: { employees?: readonly string[]; shifts?: readonly string[] },
): Promise<void> {
  const people = [...new Set(who.employees ?? [])]
  if (people.length > 0) {
    await db
      .select({ id: employees.id })
      .from(employees)
      .where(inArray(employees.id, people))
      .orderBy(employees.id)
      .for('no key update')
  }
  const rows = [...new Set(who.shifts ?? [])]
  if (rows.length > 0) {
    await db
      .select({ id: shifts.id })
      .from(shifts)
      .where(inArray(shifts.id, rows))
      .orderBy(shifts.id)
      .for('update')
  }
}
