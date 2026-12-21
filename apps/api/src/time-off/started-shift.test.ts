import { apiRoutes, type TimeOffView } from '@shifts/contracts'
import { assignments, employees, hashPin } from '@shifts/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
let pointId = ''
let startedId = ''
let laterId = ''
let employeeId = ''
const cookies = { employee: '', manager: '' }

beforeAll(async () => {
  api = await startApi('2026-12-21T05:50:00Z')
  const point = await addBase(api.db)
  pointId = point.id
  employeeId = await addEmployee(api.db, 'Iryna', point.id)
  await api.db.update(employees).set({ pinHash: hashPin('4321') }).where(eq(employees.id, employeeId))
  cookies.employee = await api.signIn(employeeId)
  cookies.manager = await api.signIn(await addUser(api.db, 'Marta', 'manager', point.id))
  const week = { weekStart: '2026-12-21', employeeId }
  startedId = await addShift(api.db, point.id, '2026-12-21T06:00:00Z', '2026-12-21T14:00:00Z', week)
  laterId = await addShift(api.db, point.id, '2026-12-22T06:00:00Z', '2026-12-22T14:00:00Z', week)
}, 120_000)
afterAll(async () => {
  await api.stop()
})

describe('time off that starts today', () => {
  it('keeps the employee on the shift already begun and frees the ones not begun', async () => {
    api.setTime('2026-12-21T06:00:00Z')
    const arrived = await api.call(apiRoutes.kioskPunch, {
      params: { pointId },
      body: { pin: '4321', punch: 'in' },
      key: 'arrive-today',
    })
    expect(arrived.status).toBe(200)
    api.setTime('2026-12-21T08:00:00Z')
    const asked = await api.call(apiRoutes.requestTimeOff, {
      body: { from: '2026-12-21', to: '2026-12-22' },
      cookie: cookies.employee,
    })
    const decided = await api.call(apiRoutes.decideTimeOff, {
      params: { pointId, timeOffId: (asked.body as TimeOffView).id },
      body: { approve: true },
      cookie: cookies.manager,
    })
    expect(decided.status).toBe(200)
    const held = await api.db.select().from(assignments)
    expect(held.map((row) => [row.shiftId, row.employeeId])).toEqual([[startedId, employeeId]])
    expect(held.some((row) => row.shiftId === laterId)).toBe(false)
  })
})
