import { apiRoutes, type WeekView } from '@shifts/contracts'
import { demandTemplates, notifications, freeShiftNotices } from '@shifts/db'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
let cookie = ''
let pointId = ''
let employee = ''

beforeAll(async () => {
  api = await startApi('2026-12-21T08:00:00Z')
  const point = await addBase(api.db)
  pointId = point.id
  employee = await addEmployee(api.db, 'Olena', point.id)
  await addEmployee(api.db, 'Petro', point.id)
  cookie = await api.signIn(await addUser(api.db, 'Marta', 'manager', point.id))
  await api.db.insert(demandTemplates).values({
    id: randomUUID(),
    pointId,
    weekday: 1,
    fromMinute: 480,
    toMinute: 960,
    position: 'barista',
    count: 3,
  })
}, 120_000)
afterAll(async () => {
  await api.stop()
})

const weekStart = '2026-12-28'
const week = () => ({ pointId, weekStart })
const shift = (startTime: string, endTime: string, employeeId: string | null) => ({
  position: 'barista' as const,
  date: '2026-12-29',
  startTime,
  endTime,
  employeeId,
})

describe('the week of a point', () => {
  it('fills the draft and says why a place stays empty', async () => {
    const answer = await api.call(apiRoutes.fillWeek, { params: week(), cookie })
    const view = answer.body as WeekView
    expect(view.shifts.filter((item) => item.employee)).toHaveLength(2)
    const [left] = view.shifts.filter((item) => !item.employee)
    expect(left?.refusals.map((item) => item.codes)).toEqual([['overlap'], ['overlap']])
    expect(view.demand).toMatchObject([{ required: 3, covered: 2 }])
  })

  it('refuses a shift that breaks a rule and lists the rule', async () => {
    const answer = await api.call(apiRoutes.createShift, {
      params: week(),
      body: shift('08:00', '10:00', employee),
      cookie,
    })
    expect(answer.problem?.violations?.map((item) => item.code)).toEqual(['shift_length'])
  })

  it('publishes, then journals and notifies a change', async () => {
    const published = await api.call(apiRoutes.publishWeek, { params: week(), cookie })
    expect((published.body as WeekView).status).toBe('published')
    const added = await api.call(apiRoutes.createShift, {
      params: week(),
      body: shift('08:00', '16:00', employee),
      cookie,
    })
    expect(added.status).toBe(200)
    const changes = await api.call(apiRoutes.listChanges, { params: week(), cookie })
    expect(changes.body).toMatchObject({ changes: [{ action: 'created' }] })
    const sent = await api.db.select().from(notifications).where(eq(notifications.userId, employee))
    expect(sent.map((item) => item.kind).sort()).toEqual([
      'schedule_changed',
      'schedule_published',
    ])
  })

  it('adds a job with the request id only for a request that released shifts', async () => {
    const body = { ...shift('08:00', '16:00', null), date: '2026-12-31' }
    await api.call(apiRoutes.createShift, { params: week(), body, cookie })
    const released = await api.db.select().from(freeShiftNotices)
    const ids = new Set(released.map((row) => row.requestId))
    expect(ids.size).toBeGreaterThan(0)
    expect(new Set(api.jobRequests)).toEqual(ids)
  })

  it('does not show another point to a manager', async () => {
    const params = { pointId: randomUUID(), weekStart }
    expect((await api.call(apiRoutes.getWeek, { params, cookie })).status).toBe(404)
  })
})
