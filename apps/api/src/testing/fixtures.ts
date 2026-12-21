import { employeePoints, employees, points, rates, rules, users, type Database } from '@shifts/db'
import type { Position, Role, RuleKind } from '@shifts/contracts'
import { randomUUID } from 'node:crypto'

/** Stage 1 values, the same as in the seed. */
const ruleValues: Record<RuleKind, number> = {
  min_shift_minutes: 240,
  max_shift_minutes: 720,
  min_rest_minutes: 660,
  max_consecutive_days: 6,
  max_week_minutes: 2880,
  overtime_week_minutes: 2400,
  adult_age: 18,
  minor_night_start: 1320,
  minor_night_end: 360,
  minor_max_day_minutes: 480,
  night_start: 1320,
  night_end: 360,
  night_premium_percent: 20,
  holiday_percent: 200,
  overtime_percent: 150,
  early_punch_minutes: 15,
  late_grace_minutes: 5,
  no_show_minutes: 30,
  auto_out_minutes: 120,
  swap_expiry_minutes: 720,
}

export async function addBase(db: Database) {
  await db
    .insert(rules)
    .values(
      Object.entries(ruleValues).map(([kind, value]) => ({
        id: randomUUID(),
        kind: kind as RuleKind,
        country: null,
        validFrom: '2020-01-01',
        value,
      })),
    )
    .onConflictDoNothing()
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
