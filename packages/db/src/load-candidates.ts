import type { LocalDate } from '@shifts/contracts'
import type { Candidate, Interval, Shift } from '@shifts/domain'
import { and, eq, gt, inArray, isNull, lt } from 'drizzle-orm'
import type { Executor } from './client.js'
import * as t from './schema.js'

/** Enough on both sides for the rules on rest, days in a row and weekly hours. */
const margin = 15 * 24 * 60 * 60_000

export type CandidateQuery = {
  /** The shifts being decided about; neighbouring ones are loaded around it. */
  around: Interval
  /** Latest local date of those shifts: a position counts when its rate has started by then. */
  date: LocalDate
} & ({ employeeIds: readonly string[] } | { pointId: string })

/**
 * Employees with everything `checkSchedule` and `fillDraft` of the domain ask about, so that every
 * process judges the same data. Lock the employees first when the answer leads to a write.
 */
export async function loadCandidates(
  db: Executor,
  query: CandidateQuery,
): Promise<(Candidate & { name: string })[]> {
  const ids =
    'pointId' in query
      ? (
          await db
            .select({ id: t.employeePoints.employeeId })
            .from(t.employeePoints)
            .where(eq(t.employeePoints.pointId, query.pointId))
        ).map((row) => row.id)
      : [...query.employeeIds]
  if (ids.length === 0) return []
  const people = await db
    .select({
      id: t.employees.id,
      name: t.users.name,
      birthDate: t.employees.birthDate,
      contractWeekMinutes: t.employees.contractWeekMinutes,
    })
    .from(t.employees)
    .innerJoin(t.users, eq(t.users.id, t.employees.id))
    .where(inArray(t.employees.id, ids))
  const links = await db
    .select()
    .from(t.employeePoints)
    .where(inArray(t.employeePoints.employeeId, ids))
  const rates = await db.select().from(t.rates).where(inArray(t.rates.employeeId, ids))
  const weekly = await db
    .select()
    .from(t.unavailability)
    .where(inArray(t.unavailability.employeeId, ids))
  const leaves = await db
    .select()
    .from(t.timeOff)
    .where(and(inArray(t.timeOff.employeeId, ids), eq(t.timeOff.status, 'approved')))
  const overtime = await db
    .select()
    .from(t.overtimeApprovals)
    .where(inArray(t.overtimeApprovals.employeeId, ids))
  const held = await db
    .select({
      employeeId: t.assignments.employeeId,
      id: t.shifts.id,
      pointId: t.shifts.pointId,
      position: t.shifts.position,
      start: t.shifts.startsAt,
      end: t.shifts.endsAt,
      country: t.points.country,
      zone: t.points.timeZone,
    })
    .from(t.assignments)
    .innerJoin(t.shifts, eq(t.shifts.id, t.assignments.shiftId))
    .innerJoin(t.points, eq(t.points.id, t.shifts.pointId))
    .where(
      and(
        inArray(t.assignments.employeeId, ids),
        isNull(t.shifts.cancelledAt),
        gt(t.assignments.endsAt, query.around.start - margin),
        lt(t.assignments.startsAt, query.around.end + margin),
      ),
    )
  return people
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((person) => {
      const own = <T extends { employeeId: string }>(rows: T[]) =>
        rows.filter((row) => row.employeeId === person.id)
      const shifts: Shift[] = own(held).map(({ id, pointId, position, start, end, country, zone }) => ({
        id,
        pointId,
        position,
        start,
        end,
        country,
        zone,
      }))
      return {
        name: person.name,
        employee: {
          id: person.id,
          birthDate: person.birthDate,
          contractMinutes: person.contractWeekMinutes,
          positions: [
            ...new Set(
              own(rates)
                .filter((row) => row.validFrom <= query.date)
                .map((row) => row.position),
            ),
          ],
          pointIds: own(links).map((row) => row.pointId),
          unavailability: own(weekly).map(({ weekday, fromMinute, toMinute }) => ({
            weekday,
            fromMinute,
            toMinute,
          })),
          leaves: own(leaves).map((row) => ({ from: row.fromDate, to: row.toDate })),
          overtimeWeeks: own(overtime).map((row) => row.weekStart),
        },
        shifts,
      }
    })
}
