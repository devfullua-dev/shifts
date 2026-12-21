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

  it('gives only the notifications newer than the one already seen', async () => {
    const list = async (query?: Record<string, string>) => {
      const call = { cookie: cookies.manager, ...(query && { query }) }
      const answer = await api.call(apiRoutes.listNotifications, call)
      return (answer.body as { notifications: { id: string }[] }).notifications
    }
    const [latest] = await list()
    expect(await list({ after: latest!.id })).toEqual([])
    const unknown = { after: '00000000-0000-4000-8000-000000000000' }
    const answer = await api.call(apiRoutes.listNotifications, {
      query: unknown,
      cookie: cookies.manager,
    })
    expect(answer.status).toBe(404)
  })

  it('does not deadlock with a manager changing the same published week', async () => {
    for (const day of [2, 3, 4, 5, 6]) {
      const date = `2027-01-0${day}`
      await addShift(api.db, pointId, `${date}T06:00:00Z`, `${date}T14:00:00Z`, {
        weekStart: day < 4 ? '2026-12-28' : '2027-01-04',
        employeeId: people.other,
      })
      const other = await api.signIn(people.other)
      const asked = await api.call(apiRoutes.requestTimeOff, {
        body: { from: date, to: date },
        cookie: other,
      })
      const [approved, added] = await Promise.all([
        api.call(apiRoutes.decideTimeOff, {
          params: { pointId, timeOffId: (asked.body as TimeOffView).id },
          body: { approve: true },
          cookie: cookies.manager,
        }),
        api.call(apiRoutes.createShift, {
          params: { pointId, weekStart: day < 4 ? '2026-12-28' : '2027-01-04' },
          body: {
            position: 'barista',
            date,
            startTime: '18:00',
            endTime: '22:00',
            employeeId: people.other,
          },
          cookie: cookies.manager,
        }),
      ])
      expect(approved.status).toBe(200)
      expect(added.problem?.type ?? 'added').not.toBe('urn:shifts:problem:conflict')
    }
  })
})
