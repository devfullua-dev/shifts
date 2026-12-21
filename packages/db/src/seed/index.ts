import type { Database, Transaction } from '../client.js'
import { loadRules } from '../load-rules.js'
import { hashPin } from '../pin.js'
import * as t from '../schema.js'
import { lockByName } from '../sql/lock.js'
import { planAttendance } from './attendance.js'
import { seedTemplates } from './demand.js'
import { seedHolidays } from './holidays.js'
import { seedId } from './ids.js'
import { employeeIdOf, pointId, seedEmployees, seedPoints, seedStaff } from './people.js'
import { anchorWeek, planSchedule, seedLeaves, seedUnavailability } from './schedule.js'

export { anchorWeek }

const seedRequestedAt = Date.parse('2026-12-18T09:00:00Z')

async function insertPeople(tx: Transaction) {
  await tx.insert(t.points).values(seedPoints.map((point) => ({ id: pointId(point.code), ...point })))
  await tx.insert(t.users).values([
    ...seedStaff.map(({ name, role, locale, point }) => ({
      id: seedId(`staff:${name}`),
      name,
      role,
      locale,
      managedPointId: point ? pointId(point) : null,
    })),
    ...seedEmployees.map(({ id, name, locale }) => ({
      id,
      name,
      role: 'employee' as const,
      locale,
    })),
  ])
  await tx.insert(t.employees).values(
    seedEmployees.map((person) => ({
      id: person.id,
      birthDate: person.birthDate,
      contractWeekMinutes: person.contractMinutes,
      pinHash: hashPin(person.pin),
    })),
  )
  await tx.insert(t.employeePoints).values(
    seedEmployees.flatMap((person) =>
      person.points.map((code) => ({ employeeId: person.id, pointId: pointId(code) })),
    ),
  )
  await tx.insert(t.rates).values(seedEmployees.flatMap((person) => person.rates))
  await tx
    .insert(t.unavailability)
    .values(
      seedUnavailability.map((item) => ({
        id: seedId(`unavailability:${item.employeeId}:${item.weekday}`),
        ...item,
      })),
    )
  await tx.insert(t.timeOff).values(
    seedLeaves.map(({ name, from, to, status }) => ({
      id: seedId(`leave:${name}:${from}`),
      employeeId: employeeIdOf(name),
      fromDate: from,
      toDate: to,
      status,
      requestedAt: seedRequestedAt,
      decidedBy: status === 'approved' ? seedId('staff:Ірина Мельник') : null,
      decidedAt: status === 'approved' ? seedRequestedAt : null,
    })),
  )
}

async function insertSchedule(tx: Transaction) {
  const { weeks, shifts } = planSchedule(await loadRules(tx))
  const { punches, corrections, noShows } = planAttendance(shifts)
  const released = new Set(noShows.map((item) => item.shiftId))
  await tx.insert(t.weeks).values(weeks)
  await tx.insert(t.shifts).values(
    shifts.map((shift) => ({
      id: shift.id,
      weekId: shift.weekId,
      pointId: shift.pointId,
      position: shift.position,
      startsAt: shift.start,
      endsAt: shift.end,
      urgent: released.has(shift.id),
    })),
  )
  await tx.insert(t.assignments).values(
    shifts.flatMap((shift) =>
      shift.employeeId && !released.has(shift.id)
        ? [
            {
              shiftId: shift.id,
              employeeId: shift.employeeId,
              startsAt: shift.start,
              endsAt: shift.end,
              assignedAt: shift.publishedAt ?? seedRequestedAt,
            },
          ]
        : [],
    ),
  )
  await tx.insert(t.punches).values(punches)
  await tx.insert(t.punches).values(corrections)
  await tx.insert(t.noShows).values(noShows)
}

/**
 * Fills an empty database with the demo data and does nothing otherwise, so every start may call
 * it. The lock makes copies that start together wait for the first one.
 */
export async function seedDatabase(db: Database): Promise<'seeded' | 'present'> {
  return db.transaction(async (tx) => {
    await lockByName(tx, 'seed')
    const [existing] = await tx.select({ id: t.points.id }).from(t.points).limit(1)
    if (existing) return 'present'
    await insertPeople(tx)
    await tx.insert(t.holidays).values(seedHolidays)
    await tx
      .insert(t.demandTemplates)
      .values(
        seedTemplates.map((item) => ({
          id: seedId(`demand:${item.pointId}:${item.weekday}:${item.fromMinute}:${item.position}`),
          ...item,
        })),
      )
    await insertSchedule(tx)
    return 'seeded'
  })
}
