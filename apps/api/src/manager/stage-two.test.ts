import { apiRoutes, type PeriodDetail } from '@shifts/contracts'
import { employees, hashPin, points } from '@shifts/db'
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addEmployee, addShift, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
const pointId = randomUUID()

beforeAll(async () => {
  api = await startApi('2027-02-15T08:00:00Z')
  await api.db.insert(points).values({
    id: pointId,
    code: 'warsaw-mokotow',
    name: 'Warsaw',
    country: 'PL',
    timeZone: 'Europe/Warsaw',
    currency: 'PLN',
  })
  const employeeId = await addEmployee(api.db, 'Ola', pointId)
  await api.db.update(employees).set({ pinHash: hashPin('4321') }).where(eq(employees.id, employeeId))
  // Published under stage 1 with eleven and a half hours of rest.
  const options = { weekStart: '2027-03-01', employeeId }
  await addShift(api.db, pointId, '2027-03-01T11:00:00Z', '2027-03-01T19:00:00Z', options)
  await addShift(api.db, pointId, '2027-03-02T06:30:00Z', '2027-03-02T14:30:00Z', options)
}, 120_000)
afterAll(async () => {
  await api.stop()
})

describe('stage 2 in the application', () => {
  it('blocks publishing another week while a published one breaks the new rest', async () => {
    const cookie = await api.signIn(await addUser(api.db, 'Marta', 'manager', pointId))
    const params = { pointId, weekStart: '2027-03-08' }
    const answer = await api.call(apiRoutes.publishWeek, { params, cookie })
    expect(answer.problem?.violations?.map((item) => item.code)).toEqual(['rest', 'rest'])
  })

  it('lists the standing violations to the manager', async () => {
    const cookie = await api.signIn(await addUser(api.db, 'Nina', 'manager', pointId))
    const answer = await api.call(apiRoutes.listViolations, { params: { pointId }, cookie })
    const { violations } = answer.body as { violations: { code: string }[] }
    expect(violations.map((item) => item.code)).toEqual(['rest', 'rest'])
  })

  it('does not pay the break of a long shift from March', async () => {
    const punch = (kind: 'in' | 'out' | 'break') =>
      api.call(apiRoutes.kioskPunch, {
        params: { pointId },
        body: { pin: '4321', punch: kind },
        key: `march-punch-${kind}`,
      })
    api.setTime('2027-03-01T11:00:00Z')
    expect((await punch('in')).status).toBe(200)
    api.setTime('2027-03-01T13:00:00Z')
    expect((await punch('break')).status).toBe(200)
    expect((await api.call(apiRoutes.kioskPunch, {
      params: { pointId },
      body: { pin: '4321', punch: 'break' },
      key: 'march-break-again',
    })).status).toBe(409)
    api.setTime('2027-03-01T19:00:00Z')
    expect((await punch('out')).status).toBe(200)
    const cookie = await api.signIn(await addUser(api.db, 'Lidia', 'accountant'))
    const params = { pointId, month: '2027-03' }
    const answer = await api.call(apiRoutes.getPeriod, { params, cookie })
    const [sheet] = (answer.body as PeriodDetail).payslips
    expect(sheet?.lines).toMatchObject([{ category: 'base', minutes: 450 }])
  })
})
