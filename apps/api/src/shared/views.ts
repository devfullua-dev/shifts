import type { ShiftView, Violation as ViolationView } from '@shifts/contracts'
import {
  assignments,
  noShows,
  points,
  shifts,
  systemClock,
  users,
  weeks,
  type Executor,
} from '@shifts/db'
import { localDate, localMinute, type Shift, type Violation } from '@shifts/domain'
import { asc, eq, inArray, type SQL } from 'drizzle-orm'

/** ISO text of an instant. The clock only lends a `Date` to format with; its time is not read. */
export const isoOf = (instant: number): string => {
  const date = systemClock.now()
  date.setTime(instant)
  return date.toISOString()
}

export const timeText = (minuteOfDay: number): string =>
  `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`

export const minuteOf = (time: string): number =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

/** Shifts as every screen shows them, in order of start. */
export async function viewShifts(db: Executor, where: SQL | undefined): Promise<ShiftView[]> {
  const rows = await db
    .select({
      shift: shifts,
      pointName: points.name,
      zone: points.timeZone,
      status: weeks.status,
      employeeId: users.id,
      employeeName: users.name,
    })
    .from(shifts)
    .innerJoin(points, eq(points.id, shifts.pointId))
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .leftJoin(assignments, eq(assignments.shiftId, shifts.id))
    .leftJoin(users, eq(users.id, assignments.employeeId))
    .where(where)
    .orderBy(asc(shifts.startsAt), asc(shifts.id))
  if (rows.length === 0) return []
  const missed = await db
    .select({ shiftId: noShows.shiftId })
    .from(noShows)
    .where(
      inArray(
        noShows.shiftId,
        rows.map((row) => row.shift.id),
      ),
    )
  const absent = new Set(missed.map((row) => row.shiftId))
  return rows.map(({ shift, zone, ...row }) => ({
    id: shift.id,
    pointId: shift.pointId,
    pointName: row.pointName,
    position: shift.position,
    date: localDate(shift.startsAt, zone),
    startTime: timeText(localMinute(shift.startsAt, zone)),
    endTime: timeText(localMinute(shift.endsAt, zone)),
    startsAt: isoOf(shift.startsAt),
    endsAt: isoOf(shift.endsAt),
    employee:
      row.employeeId === null ? null : { id: row.employeeId, name: row.employeeName! },
    published: row.status === 'published',
    noShow: absent.has(shift.id),
    urgent: shift.urgent,
  }))
}

export const violationViews = (
  found: readonly Violation[],
  employeeId: string | null,
  involved: readonly Shift[],
): ViolationView[] =>
  found.map(({ code, shiftId }) => {
    const shift = involved.find((item) => item.id === shiftId)!
    return {
      code,
      shiftId,
      employeeId,
      pointId: shift.pointId,
      position: shift.position,
      startsAt: isoOf(shift.start),
      endsAt: isoOf(shift.end),
    }
  })
