import { apiRoutes } from '@shifts/contracts'
import { assignments } from '@shifts/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
let shiftId = ''
let restShiftId = ''
let laterShiftId = ''
const cookies: string[] = []

beforeAll(async () => {
  api = await startApi('2026-12-21T08:00:00Z')
  const point = await addBase(api.db)
  for (let index = 0; index < 30; index += 1) {
    const id = await addEmployee(api.db, `Barista ${index}`, point.id)
    cookies.push(await api.signIn(id))
  }
  const week = { weekStart: '2026-12-21' }
  shiftId = await addShift(api.db, point.id, '2026-12-23T06:00:00Z', '2026-12-23T14:00:00Z', week)
  restShiftId = await addShift(
    api.db,
    point.id,
    '2026-12-23T16:00:00Z',
    '2026-12-23T20:00:00Z',
    week,
  )
  laterShiftId = await addShift(
    api.db,
    point.id,
    '2026-12-26T06:00:00Z',
    '2026-12-26T14:00:00Z',
    week,
  )
}, 120_000)
afterAll(async () => {
  await api.stop()
})

const claim = (id: string, cookie: string, key?: string) =>
  api.call(apiRoutes.claimShift, { params: { shiftId: id }, cookie, ...(key && { key }) })

describe('claiming a free shift', () => {
  it('gives it to exactly one of thirty who ask at once', async () => {
    const answers = await Promise.all(
      cookies.map((cookie, index) => claim(shiftId, cookie, `claim-key-${index}`)),
    )
    const winners = answers.filter((answer) => answer.status === 200)
    expect(winners).toHaveLength(1)
    const losers = answers.filter((answer) => answer.status === 409)
    expect(losers).toHaveLength(29)
    expect(new Set(losers.map((answer) => answer.problem?.type))).toEqual(
      new Set(['urn:shifts:problem:shift_taken']),
    )
    const rows = await api.db.select().from(assignments).where(eq(assignments.shiftId, shiftId))
    expect(rows).toHaveLength(1)

    const index = answers.indexOf(winners[0]!)
    const repeat = await claim(shiftId, cookies[index]!, `claim-key-${index}`)
    expect(repeat).toMatchObject({ status: 200, body: winners[0]!.body })

    const tooSoon = await claim(restShiftId, cookies[index]!)
    expect(new Set(tooSoon.problem?.violations?.map((item) => item.code))).toEqual(new Set(['rest']))
    const listed = await api.call(apiRoutes.openShifts, { cookie: cookies[index]! })
    expect(JSON.stringify(listed.body)).not.toContain(restShiftId)
  })

  it('lists a free shift to those who may take it', async () => {
    const answers = await Promise.all(
      cookies.map((cookie) => api.call(apiRoutes.openShifts, { cookie })),
    )
    const seen = answers.filter((answer) => JSON.stringify(answer.body).includes(restShiftId))
    expect(seen).toHaveLength(29)
  })

  it('refuses a key used for another shift', async () => {
    expect((await claim(laterShiftId, cookies[0]!, 'shared-key-1')).status).toBe(200)
    const answer = await claim(shiftId, cookies[0]!, 'shared-key-1')
    expect(answer.problem?.type).toBe('urn:shifts:problem:idempotency_conflict')
  })
})
