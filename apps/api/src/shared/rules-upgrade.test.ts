import { apiRoutes, type PeriodDetail, type Rule, type WeekView } from '@shifts/contracts'
import { cachePrefix, createCache, createRedis, employees, hashPin, points, rules } from '@shifts/db'
import { testRedisUrl } from '@shifts/db/testing'
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addEmployee, addShift, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'
import { rulesKey } from './load.js'

/** The rules a v1.0.0 API left in Redis: no row of the kinds of stage 2 and none valid from 2027-03-01. */
const redis = createRedis(testRedisUrl(), () => undefined)
const cache = createCache(redis, () => undefined)
const releaseOneKey = 'shifts:cache:rules'
const pointId = randomUUID()
let api: TestApi
let staleRows: Rule[] = []
let employeeId = ''

beforeAll(async () => {
  api = await startApi('2027-03-01T08:00:00Z', { cache })
  const all = await api.db.select().from(rules)
  staleRows = all
    .filter((row) => row.validFrom < '2027-03-01' && !row.kind.startsWith('break_') && row.kind !== 'overtime_day_minutes')
    .map(({ kind, country, validFrom, value }) => ({ kind, country, validFrom, value }))
  await api.db.insert(points).values({
    id: pointId,
    code: 'warsaw-mokotow',
    name: 'Warsaw',
    country: 'PL',
    timeZone: 'Europe/Warsaw',
    currency: 'PLN',
  })
  employeeId = await addEmployee(api.db, 'Ola', pointId)
  await api.db.update(employees).set({ pinHash: hashPin('4321') }).where(eq(employees.id, employeeId))
  // Published under stage 1 with eleven and a half hours of rest.
  const options = { weekStart: '2027-03-01', employeeId }
  await addShift(api.db, pointId, '2027-03-01T11:00:00Z', '2027-03-01T19:00:00Z', options)
  await addShift(api.db, pointId, '2027-03-02T06:30:00Z', '2027-03-02T14:30:00Z', options)
}, 120_000)
afterAll(async () => {
  await redis.del(releaseOneKey, cachePrefix + rulesKey)
  redis.disconnect()
  await api.stop()
})

const open = async () => {
  const manager = await api.signIn(await addUser(api.db, `Marta ${randomUUID()}`, 'manager', pointId))
  const accountant = await api.signIn(await addUser(api.db, `Lidia ${randomUUID()}`, 'accountant'))
  const params = { pointId, weekStart: '2027-03-01' }
  const week = await api.call(apiRoutes.getWeek, { params, cookie: manager })
  const timesheet = await api.call(apiRoutes.getTimesheet, {
    params: { pointId },
    query: { from: '2027-03-01', to: '2027-03-07' },
    cookie: manager,
  })
  const period = await api.call(apiRoutes.getPeriod, { params: { pointId, month: '2027-03' }, cookie: accountant })
  const listed = await api.call(apiRoutes.listViolations, { params: { pointId }, cookie: manager })
  return { week, timesheet, period, listed }
}

const expectUpgraded = async () => {
  const { week, timesheet, period, listed } = await open()
  // The harness fails the test on any 5xx; these are the answers that matter after the upgrade.
  expect(timesheet.status).toBe(200)
  expect((period.body as PeriodDetail).status).toBe('open')
  const view = week.body as WeekView
  expect(view.shifts.flatMap((item) => item.violations)).toContain('rest')
  const { violations } = listed.body as { violations: { code: string }[] }
  expect(violations.map((item) => item.code)).toEqual(['rest', 'rest'])
}

describe('the rules cache of v1.0.0 after the upgrade', () => {
  it('has rows that pass the schema one by one but lack the rules of stage 2', () => {
    expect(staleRows.length).toBeGreaterThan(0)
    expect(staleRows.some((row) => row.kind === 'min_rest_minutes')).toBe(true)
  })

  it('is left under its own key: the new release reads and writes another one', async () => {
    await redis.set(releaseOneKey, JSON.stringify(staleRows), 'EX', 60)
    await expectUpgraded()
    expect(await redis.exists(releaseOneKey)).toBe(1)
    expect(await redis.exists(cachePrefix + rulesKey)).toBe(1)
  })

  it('is not trusted even under the key of this release when a kind is missing', async () => {
    await redis.del(releaseOneKey)
    await redis.set(cachePrefix + rulesKey, JSON.stringify(staleRows), 'EX', 60)
    await expectUpgraded()
    const refilled = new Set((JSON.parse((await redis.get(cachePrefix + rulesKey))!) as Rule[]).map((row) => row.kind))
    expect(refilled.has('break_minutes')).toBe(true)
  })
})
