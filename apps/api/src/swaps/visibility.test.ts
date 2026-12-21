import { apiRoutes, type SwapView } from '@shifts/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
const cookies = { offers: '', free: '', busy: '' }
let swapId = ''

beforeAll(async () => {
  api = await startApi('2026-12-21T08:00:00Z')
  const point = await addBase(api.db)
  const offers = await addEmployee(api.db, 'Anna', point.id)
  const free = await addEmployee(api.db, 'Bohdan', point.id)
  const busy = await addEmployee(api.db, 'Chrystyna', point.id)
  cookies.offers = await api.signIn(offers)
  cookies.free = await api.signIn(free)
  cookies.busy = await api.signIn(busy)
  const week = { weekStart: '2026-12-21' }
  const offered = await addShift(api.db, point.id, '2026-12-24T06:00:00Z', '2026-12-24T14:00:00Z', {
    ...week,
    employeeId: offers,
  })
  // The third colleague works at that very time: taking the shift would overlap hers.
  await addShift(api.db, point.id, '2026-12-24T08:00:00Z', '2026-12-24T16:00:00Z', {
    ...week,
    employeeId: busy,
  })
  const made = await api.call(apiRoutes.offerSwap, {
    body: { shiftId: offered, toEmployeeId: null },
    cookie: cookies.offers,
  })
  swapId = (made.body as SwapView).id
}, 120_000)
afterAll(async () => {
  await api.stop()
})

const incoming = async (cookie: string) => {
  const answer = await api.call(apiRoutes.listSwaps, { cookie })
  return (answer.body as { incoming: SwapView[] }).incoming.map((swap) => swap.id)
}

describe('a swap offered to everybody', () => {
  it('is shown only to the colleagues who can take the shift', async () => {
    expect(await incoming(cookies.free)).toEqual([swapId])
    expect(await incoming(cookies.busy)).toEqual([])
  })
})
