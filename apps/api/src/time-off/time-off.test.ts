import { apiRoutes, type TimeOffView } from '@shifts/contracts'
import { assignments, freeShiftNotices, notifications } from '@shifts/db'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
let pointId = ''
let shiftId = ''
const people = { away: '', other: '', manager: '' }
const cookies = { away: '', manager: '' }

beforeAll(async () => {
  api = await startApi('2026-12-21T08:00:00Z')
  const point = await addBase(api.db)
  pointId = point.id
  people.away = await addEmployee(api.db, 'Iryna', point.id)
  people.other = await addEmployee(api.db, 'Taras', point.id)
  people.manager = await addUser(api.db, 'Marta', 'manager', point.id)
  cookies.away = await api.signIn(people.away)
  cookies.manager = await api.signIn(people.manager)
  shiftId = await addShift(api.db, point.id, '2026-12-24T06:00:00Z', '2026-12-24T14:00:00Z', {
    weekStart: '2026-12-21',
    employeeId: people.away,
  })
}, 120_000)
afterAll(async () => {
  await api.stop()
})

describe('time off', () => {
  it('frees the published shifts it overlaps and tells the manager', async () => {
    const body = { from: '2026-12-24', to: '2026-12-25' }
    const asked = await api.call(apiRoutes.requestTimeOff, { body, cookie: cookies.away })
    const request = asked.body as TimeOffView
    const again = await api.call(apiRoutes.requestTimeOff, { body, cookie: cookies.away })
    expect(again.problem?.type).toBe('urn:shifts:problem:time_off_state')
    const waiting = await api.call(apiRoutes.listRequests, {
      params: { pointId },
      cookie: cookies.manager,
    })
    expect(waiting.body).toMatchObject({ timeOff: [{ id: request.id }] })
    await api.call(apiRoutes.decideTimeOff, {
      params: { pointId, timeOffId: request.id },
      body: { approve: true },
      cookie: cookies.manager,
    })
    expect(await api.db.select().from(assignments)).toEqual([])
    const queued = await api.db.select().from(freeShiftNotices)
    expect(queued.map((row) => [row.userId, row.shiftId])).toEqual([[people.other, shiftId]])
    const sent = await api.db.select().from(notifications)
    expect(sent.map((row) => row.kind).sort()).toEqual([
      'schedule_changed',
      'shifts_released',
      'time_off_approved',
    ])
    const seen = await api.call(apiRoutes.listNotifications, { cookie: cookies.manager })
    expect(seen.body).toMatchObject({
      notifications: [{ type: 'shifts_released', shifts: [{ id: shiftId }] }],
    })
  })
})
