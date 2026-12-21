import { apiRoutes, type SwapView } from '@shifts/contracts'
import { assignments, notifications } from '@shifts/db'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
let pointId = ''
const people = { a: '', b: '' }
const cookies = { a: '', b: '', manager: '' }
const shiftIds = { offered: '', second: '', free: '' }

beforeAll(async () => {
  api = await startApi('2026-12-21T08:00:00Z')
  const point = await addBase(api.db)
  pointId = point.id
  people.a = await addEmployee(api.db, 'Anna', point.id)
  people.b = await addEmployee(api.db, 'Bohdan', point.id)
  cookies.a = await api.signIn(people.a)
  cookies.b = await api.signIn(people.b)
  cookies.manager = await api.signIn(await addUser(api.db, 'Marta', 'manager', point.id))
  const add = (starts: string, ends: string, employeeId?: string) =>
    addShift(api.db, point.id, starts, ends, {
      weekStart: '2026-12-21',
      ...(employeeId && { employeeId }),
    })
  shiftIds.offered = await add('2026-12-24T06:00:00Z', '2026-12-24T14:00:00Z', people.a)
  shiftIds.second = await add('2026-12-26T06:00:00Z', '2026-12-26T14:00:00Z', people.a)
  shiftIds.free = await add('2026-12-23T16:00:00Z', '2026-12-23T22:00:00Z')
}, 120_000)
afterAll(async () => {
  await api.stop()
})

const holders = async () => {
  const rows = await api.db.select().from(assignments)
  return Object.fromEntries(rows.map((row) => [row.shiftId, row.employeeId]))
}
const offer = async (shiftId: string) => {
  const body = { shiftId, toEmployeeId: people.b }
  return (await api.call(apiRoutes.offerSwap, { body, cookie: cookies.a })).body as SwapView
}
const accept = (swapId: string) =>
  api.call(apiRoutes.acceptSwap, {
    params: { swapId },
    body: { returnShiftId: null },
    cookie: cookies.b,
  })
const approve = (swapId: string) =>
  api.call(apiRoutes.decideSwap, {
    params: { pointId, swapId },
    body: { approve: true },
    cookie: cookies.manager,
  })

describe('a swap', () => {
  it('is refused when the colleague took a shift that now breaks the rest', async () => {
    const swap = await offer(shiftIds.offered)
    expect((await accept(swap.id)).status).toBe(200)
    const claimed = await api.call(apiRoutes.claimShift, {
      params: { shiftId: shiftIds.free },
      cookie: cookies.b,
    })
    expect(claimed.status).toBe(200)
    const before = await holders()
    const answer = await approve(swap.id)
    expect(new Set(answer.problem?.violations?.map((item) => item.code))).toEqual(new Set(['rest']))
    expect(await holders()).toEqual(before)
  })

  it('moves the shift and tells both once', async () => {
    const swap = await offer(shiftIds.second)
    await accept(swap.id)
    const answer = await approve(swap.id)
    expect((answer.body as SwapView).status).toBe('approved')
    expect((await holders())[shiftIds.second]).toBe(people.b)
    const sent = await api.db.select().from(notifications)
    const told = sent.filter((item) => item.kind === 'swap_approved').map((item) => item.userId)
    expect(told.sort()).toEqual([people.a, people.b].sort())
    expect((await approve(swap.id)).problem?.type).toBe('urn:shifts:problem:swap_state')
  })

  it('cannot be offered less than twelve hours before the shift', async () => {
    api.setTime('2026-12-23T19:00:00Z')
    const answer = await api.call(apiRoutes.offerSwap, {
      body: { shiftId: shiftIds.offered, toEmployeeId: people.b },
      cookie: cookies.a,
    })
    expect(answer.problem?.type).toBe('urn:shifts:problem:swap_expired')
  })
})
