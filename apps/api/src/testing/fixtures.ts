import {
  assignments,
  employeePoints,
  employees,
  points,
  rates,
  shifts,
  users,
  weeks,
  type Database,
} from '@shifts/db'
import { and, eq } from 'drizzle-orm'
import type { Position, Role } from '@shifts/contracts'
import { randomUUID } from 'node:crypto'

export async function addBase(db: Database) {
  const point = { id: randomUUID(), code: 'kyiv-podil', name: 'Kyiv Podil' }
  await db
    .insert(points)
    .values({ ...point, country: 'UA', timeZone: 'Europe/Kyiv', currency: 'UAH' })
  return point
}

export async function addUser(db: Database, name: string, role: Role, pointId?: string) {
  const id = randomUUID()
  const managedPointId = role === 'manager' ? pointId : null
  await db.insert(users).values({ id, name, role, locale: 'uk', managedPointId })
  return id
}

export async function addEmployee(
  db: Database,
  name: string,
  pointId: string,
  position: Position = 'barista',
) {
  const id = await addUser(db, name, 'employee')
  await db.insert(employees).values({
    id,
    birthDate: '1995-05-05',
    contractWeekMinutes: 2400,
    pinHash: `unset-${id}`,
  })
  await db.insert(employeePoints).values({ employeeId: id, pointId })
  await db.insert(rates).values({ employeeId: id, position, validFrom: '2020-01-01', perHour: 10000 })
  return id
}

/** A shift of a published or draft week; the week row is made when it is missing. */
export async function addShift(
  db: Database,
  pointId: string,
  starts: string,
  ends: string,
  options: { weekStart: string; status?: 'draft' | 'published'; employeeId?: string },
) {
  await db
    .insert(weeks)
    .values({
      id: randomUUID(),
      pointId,
      weekStart: options.weekStart,
      status: options.status ?? 'published',
    })
    .onConflictDoNothing()
  const [week] = await db
    .select()
    .from(weeks)
    .where(and(eq(weeks.pointId, pointId), eq(weeks.weekStart, options.weekStart)))
  const id = randomUUID()
  const startsAt = Date.parse(starts)
  const endsAt = Date.parse(ends)
  await db
    .insert(shifts)
    .values({ id, weekId: week!.id, pointId, position: 'barista', startsAt, endsAt, urgent: false })
  if (options.employeeId) {
    await db
      .insert(assignments)
      .values({ shiftId: id, employeeId: options.employeeId, startsAt, endsAt, assignedAt: startsAt })
  }
  return id
}
