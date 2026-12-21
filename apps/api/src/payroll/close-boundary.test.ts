import { apiRoutes, type PeriodDetail } from '@shifts/contracts'
import { employees, hashPin } from '@shifts/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
let pointId = ''
let accountant = ''

beforeAll(async () => {
  api = await startApi('2026-11-30T05:50:00Z')
  const point = await addBase(api.db)
  pointId = point.id
  const employeeId = await addEmployee(api.db, 'Zoia', point.id)
  await api.db.update(employees).set({ pinHash: hashPin('4321') }).where(eq(employees.id, employeeId))
  accountant = await api.signIn(await addUser(api.db, 'Lidia', 'accountant'))
  await addShift(api.db, point.id, '2026-11-30T06:00:00Z', '2026-11-30T14:00:00Z', {
    weekStart: '2026-11-30',
    employeeId,
  })
  // The first of December is a Tuesday of the same week: its shift is the next month's.
  await addShift(api.db, point.id, '2026-12-01T07:00:00Z', '2026-12-01T15:00:00Z', {
    weekStart: '2026-11-30',
    employeeId,
  })
}, 120_000)
afterAll(async () => {
  await api.stop()
})

const punch = (kind: 'in' | 'out', key: string) =>
  api.call(apiRoutes.kioskPunch, { params: { pointId }, body: { pin: '4321', punch: kind }, key })

describe('closing a month', () => {
  it('is not held back by a shift of the next month that is still going', async () => {
    api.setTime('2026-11-30T06:00:00Z')
    expect((await punch('in', 'in-november')).status).toBe(200)
    api.setTime('2026-11-30T14:00:00Z')
    expect((await punch('out', 'out-november')).status).toBe(200)
    api.setTime('2026-12-01T07:00:00Z')
    expect((await punch('in', 'in-december')).status).toBe(200)
    api.setTime('2026-12-01T09:00:00Z')
    const closed = await api.call(apiRoutes.closePeriod, {
      params: { pointId, month: '2026-11' },
      cookie: accountant,
    })
    expect(closed.problem).toBeUndefined()
    expect((closed.body as PeriodDetail).payslips.map((sheet) => sheet.total)).toEqual([80_000])
  })
})
