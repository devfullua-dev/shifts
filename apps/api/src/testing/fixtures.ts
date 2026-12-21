import { employeePoints, employees, points, rates, users, type Database } from '@shifts/db'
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
