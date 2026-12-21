import type { ViolationCode, WeekView } from '@shifts/contracts'
import { shifts, weeks, type Executor } from '@shifts/db'
import {
  addDays,
  checkSchedule,
  localMinute,
  recurringInterval,
  splitByDay,
  weekday,
  weekStart as mondayOf,
} from '@shifts/domain'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { brokenBy } from '../shared/load.js'
import { timeText, viewShifts } from '../shared/views.js'
import { emptyShiftFaults } from './faults.js'
import { loadWeek, type PointRow, type WeekData } from './week-data.js'

const codesOf = (items: readonly { code: ViolationCode }[]): ViolationCode[] =>
  [...new Set(items.map((item) => item.code))].sort()

function demandOf({ point, weekStart, templates, shifts: own }: WeekData, held: Set<string>) {
  return [0, 1, 2, 3, 4, 5, 6].flatMap((offset) => {
    const date = addDays(weekStart, offset)
    return templates
      .filter((item) => item.weekday === weekday(date))
      .sort((a, b) => a.fromMinute - b.fromMinute || a.position.localeCompare(b.position))
      .map((item) => {
        const interval = recurringInterval(date, item.fromMinute, item.toMinute, point.zone)
        const covered = own.filter(
          (shift) =>
            held.has(shift.id) &&
            shift.position === item.position &&
            shift.start === interval.start &&
            shift.end === interval.end,
        ).length
        return {
          date,
          startTime: timeText(localMinute(interval.start, point.zone)),
          endTime: timeText(localMinute(interval.end, point.zone)),
          position: item.position,
          required: item.count,
          covered,
        }
      })
  })
}

/** The grid of one week: shifts with their faults, hours of people and demand against cover. */
export async function weekView(db: Executor, point: PointRow, weekStart: string): Promise<WeekView> {
  const data = await loadWeek(db, point, weekStart)
  const inWeek = db
    .select({ id: weeks.id })
    .from(weeks)
    .where(and(eq(weeks.pointId, point.id), eq(weeks.weekStart, weekStart)))
  const views = await viewShifts(
    db,
    and(inArray(shifts.weekId, inWeek), isNull(shifts.cancelledAt)),
  )
  const byId = new Map(data.shifts.map((shift) => [shift.id, shift]))
  const faults = data.people.flatMap((person) =>
    checkSchedule(person.employee, person.shifts, data.rulebook).map((item) => ({
      ...item,
      employeeId: person.employee.id,
    })),
  )
  const held = new Set(views.filter((view) => view.employee).map((view) => view.id))
  return {
    pointId: point.id,
    pointName: point.name,
    weekStart,
    status: data.status,
    shifts: views.map((view) => {
      const shift = byId.get(view.id)!
      const empty = !view.employee
      return {
        ...view,
        violations: empty
          ? codesOf(emptyShiftFaults(shift, data.rulebook))
          : codesOf(
              faults.filter(
                (item) => item.shiftId === view.id && item.employeeId === view.employee!.id,
              ),
            ),
        refusals:
          empty && data.status === 'draft'
            ? data.people.flatMap((person) => {
                const codes = codesOf(brokenBy(person, { add: [shift] }, data.rulebook))
                return codes.length > 0 ? [{ employeeId: person.employee.id, codes }] : []
              })
            : [],
      }
    }),
    employees: data.people.map(({ name, employee, shifts: mine }) => ({
      id: employee.id,
      name,
      positions: [...employee.positions],
      minutes: mine
        .flatMap((shift) => splitByDay(shift, shift.zone))
        .filter((part) => mondayOf(part.date) === weekStart)
        .reduce((sum, part) => sum + (part.end - part.start) / 60_000, 0),
      contractMinutes: employee.contractMinutes,
      overtimeConfirmed: employee.overtimeWeeks.includes(weekStart),
    })),
    demand: demandOf(data, held),
  }
}
