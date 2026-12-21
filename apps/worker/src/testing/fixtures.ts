import { randomUUID } from 'node:crypto'
import type { Position } from '@shifts/contracts'
import {
  assignments,
  createLogger,
  employeePoints,
  employees,
  points,
  punches,
  rates,
  shifts,
  systemClock,
  users,
  weeks,
  type Database,
} from '@shifts/db'
import type { JobContext } from '../jobs/context.js'

export const hour = 60 * 60_000
export const minutes = (count: number): number => count * 60_000

/** Monday 14 December 2026, 08:00 in Kyiv. */
export const shiftStart = Date.parse('2026-12-14T06:00:00Z')
export const shiftEnd = shiftStart + 8 * hour

/** A clock the test moves; the worker never sees the real time. */
export function testContext(db: Database, start: number) {
  let current = start
  const context: JobContext = {
    db,
    clock: {
      now: () => {
        const date = systemClock.now()
        date.setTime(current)
        return date
      },
    },
    logger: createLogger({ service: 'worker-test', level: 'silent' }),
  }
  return { context, moveTo: (instant: number) => void (current = instant) }
}

export async function seedPoint(db: Database) {
  const id = randomUUID()
  await db.insert(points).values({
    id,
    code: `point-${id}`,
    name: 'Podil',
    country: 'UA',
    timeZone: 'Europe/Kyiv',
    currency: 'UAH',
  })
  const managerId = randomUUID()
  await db.insert(users).values({
    id: managerId,
    name: `manager-${managerId}`,
    role: 'manager',
    locale: 'uk',
    managedPointId: id,
  })
  return { id, managerId }
}

export async function seedEmployee(db: Database, pointId: string): Promise<string> {
  const id = randomUUID()
  await db.insert(users).values({ id, name: `employee-${id}`, role: 'employee', locale: 'uk' })
  await db
    .insert(employees)
    .values({ id, birthDate: '1995-05-05', contractWeekMinutes: 2400, pinHash: id })
  await db.insert(employeePoints).values({ employeeId: id, pointId })
  await db
    .insert(rates)
    .values({ employeeId: id, position: 'barista', validFrom: '2026-01-01', perHour: 10_000 })
  return id
}

export interface ShiftSeed {
  pointId: string
  employeeId?: string
  startsAt?: number
  endsAt?: number
  position?: Position
  published?: boolean
  assignedAt?: number
}

export async function seedShift(db: Database, seed: ShiftSeed): Promise<string> {
  const { pointId, employeeId, startsAt = shiftStart, endsAt = shiftEnd } = seed
  const published = seed.published ?? true
  const [week] = await db
    .insert(weeks)
    .values({
      id: randomUUID(),
      pointId,
      weekStart: '2026-12-14',
      status: published ? 'published' : 'draft',
    })
    .onConflictDoUpdate({
      target: [weeks.pointId, weeks.weekStart],
      set: { status: published ? 'published' : 'draft' },
    })
    .returning({ id: weeks.id })
  const id = randomUUID()
  await db.insert(shifts).values({
    id,
    weekId: week?.id ?? '',
    pointId,
    position: seed.position ?? 'barista',
    startsAt,
    endsAt,
    urgent: false,
  })
  if (employeeId !== undefined) {
    const assignedAt = seed.assignedAt ?? startsAt - 24 * hour
    await db
      .insert(assignments)
      .values({ shiftId: id, employeeId, startsAt, endsAt, assignedAt })
  }
  return id
}

export async function seedPunch(
  db: Database,
  shiftId: string,
  employeeId: string,
  kind: 'in' | 'out',
  at: number,
): Promise<void> {
  await db.insert(punches).values({
    id: randomUUID(),
    shiftId,
    employeeId,
    kind,
    at,
    source: 'kiosk',
    earlyApproved: false,
    createdAt: at,
    requestId: 'kiosk',
  })
}
