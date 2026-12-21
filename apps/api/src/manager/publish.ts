import { assignments, overtimeApprovals, shifts, weeks } from '@shifts/db'
import { lockScheduleRows } from '@shifts/db'
import { addDays, checkSchedule, fillDraft, openPlaces, type Shift } from '@shifts/domain'
import { and, eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { ProblemError } from '../http/problem.js'
import {  } from '../shared/load.js'
import { announceFree, notify } from '../shared/notify.js'
import { violationViews } from '../shared/views.js'
import { emptyShiftFaults } from './faults.js'
import type { Change } from './shifts.js'
import { loadWeek, lockWeek, type WeekData } from './week-data.js'

/** Locks the week and its people, then reads them. */
async function draftWeek({ tx, point }: Change, weekStart: string) {
  const week = await lockWeek(tx, point.id, weekStart)
  if (week.status !== 'draft') throw new ProblemError('week_state')
  const draft = await loadWeek(tx, point, weekStart)
  await lockScheduleRows(tx, {
    employeeIds: draft.people.map((person) => person.employee.id),
    shiftIds: draft.shifts.map((shift) => shift.id),
  })
  return { week, data: await loadWeek(tx, point, weekStart) }
}

const holdersOf = async ({ tx }: Change, data: WeekData) => {
  if (data.shifts.length === 0) return new Map<string, string>()
  const rows = await tx
    .select()
    .from(assignments)
    .where(
      inArray(
        assignments.shiftId,
        data.shifts.map((shift) => shift.id),
      ),
    )
  return new Map(rows.map((row) => [row.shiftId, row.employeeId]))
}

/** Checks the whole week and lists every fault of every shift; one of them blocks it. */
export async function publishWeek(change: Change, weekStart: string): Promise<void> {
  const { tx, now } = change
  const { week, data } = await draftWeek(change, weekStart)
  const holders = await holdersOf(change, data)
  const own = new Set(data.shifts.map((shift) => shift.id))
  const violations = data.people.flatMap((person) => {
    const id = person.employee.id
    const found = checkSchedule(person.employee, person.shifts, data.rulebook).filter(
      (item) => own.has(item.shiftId) && holders.get(item.shiftId) === id,
    )
    return violationViews(found, id, person.shifts)
  })
  const empty = data.shifts.filter((shift) => !holders.has(shift.id))
  for (const shift of empty) {
    violations.push(
      ...violationViews(emptyShiftFaults(shift, data.rulebook), null, [shift]),
    )
  }
  if (violations.length > 0) throw new ProblemError('rule_violation', { violations })
  await tx.update(weeks).set({ status: 'published', publishedAt: now }).where(eq(weeks.id, week.id))
  await notify(
    tx,
    now,
    [...new Set(holders.values())].map((userId) => ({
      userId,
      kind: 'schedule_published',
      payload: { pointId: week.pointId, weekStart },
      dedupeKey: `schedule_published:${week.id}:${userId}`,
    })),
  )
  await announceFree(tx, now, empty, data.rulebook, addDays(weekStart, 6))
}

/** Puts people on the empty places of the demand and on empty shifts of the draft. */
export async function fillWeek(change: Change, weekStart: string): Promise<void> {
  const { tx, point, now } = change
  const { week, data } = await draftWeek(change, weekStart)
  const holders = await holdersOf(change, data)
  const empty = data.shifts.filter((shift) => !holders.has(shift.id))
  const missing = openPlaces(point, weekStart, data.templates, data.shifts)
  const created = new Set(missing.map((shift) => shift.id))
  const taken = new Set(empty.map((shift) => shift.id))
  const result = fillDraft({
    weekStart,
    places: [...empty, ...missing],
    candidates: data.people.map((person) => ({
      employee: person.employee,
      shifts: person.shifts.filter((shift) => !taken.has(shift.id)),
    })),
    rules: data.rulebook,
  })
  const chosen = new Map(result.assignments.map((item) => [item.shiftId, item.employeeId]))
  const ids = new Map(missing.map((shift) => [shift.id, randomUUID()]))
  const placed: Shift[] = [...empty, ...missing]
  for (const shift of placed) {
    const id = ids.get(shift.id) ?? shift.id
    if (created.has(shift.id)) {
      await tx.insert(shifts).values({
        id,
        weekId: week.id,
        pointId: point.id,
        position: shift.position,
        startsAt: shift.start,
        endsAt: shift.end,
        urgent: false,
      })
    }
    const employeeId = chosen.get(shift.id)
    if (employeeId) {
      await tx.insert(assignments).values({
        shiftId: id,
        employeeId,
        startsAt: shift.start,
        endsAt: shift.end,
        assignedAt: now,
      })
    }
  }
}

/** Overtime is allowed per employee and week; taking it back must not strand a schedule. */
export async function confirmOvertime(
  change: Change,
  weekStart: string,
  { employeeId, confirmed }: { employeeId: string; confirmed: boolean },
): Promise<void> {
  const { tx, user, now } = change
  await lockScheduleRows(tx, { employeeIds: [employeeId] })
  const data = await loadWeek(tx, change.point, weekStart)
  const person = data.people.find((item) => item.employee.id === employeeId)
  if (!person) throw new ProblemError('not_found')
  if (confirmed) {
    await tx
      .insert(overtimeApprovals)
      .values({ employeeId, weekStart, approvedBy: user.id, approvedAt: now })
      .onConflictDoNothing()
    return
  }
  const overtimeWeeks = person.employee.overtimeWeeks.filter((item) => item !== weekStart)
  const without = { ...person, employee: { ...person.employee, overtimeWeeks } }
  const needed = checkSchedule(without.employee, person.shifts, data.rulebook).filter(
    (item) => item.code === 'overtime_unconfirmed',
  )
  if (data.status === 'published' && needed.length > 0) {
    throw new ProblemError('rule_violation', {
      violations: violationViews(needed, employeeId, person.shifts),
    })
  }
  await tx
    .delete(overtimeApprovals)
    .where(
      and(
        eq(overtimeApprovals.employeeId, employeeId),
        eq(overtimeApprovals.weekStart, weekStart),
      ),
    )
}
