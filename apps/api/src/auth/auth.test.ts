import { apiRoutes } from '@shifts/contracts'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'

let api: TestApi
let employee = ''
let manager = ''

beforeAll(async () => {
  api = await startApi('2026-12-21T08:00:00Z')
  const point = await addBase(api.db)
  employee = await addEmployee(api.db, 'Olena', point.id)
  manager = await addUser(api.db, 'Marta', 'manager', point.id)
}, 120_000)
afterAll(async () => {
  await api.stop()
})

describe('sign-in', () => {
  it('lists the users to choose from without their secrets', async () => {
    const { body } = await api.call(apiRoutes.listUsers)
    expect(body).toEqual({
      users: [
        { id: manager, name: 'Marta', role: 'manager' },
        { id: employee, name: 'Olena', role: 'employee' },
      ],
    })
  })

  it('keeps the session in a cookie until sign-out', async () => {
    const cookie = await api.signIn(employee)
    const me = await api.call(apiRoutes.me, { cookie })
    expect(me.body).toMatchObject({ name: 'Olena', points: [{ code: 'kyiv-podil' }] })
    await api.call(apiRoutes.signOut, { cookie })
    expect((await api.call(apiRoutes.me, { cookie })).status).toBe(401)
  })

  it('treats a damaged cookie as signed out', async () => {
    const cookie = 'shifts_session=%%%broken'
    expect((await api.call(apiRoutes.me, { cookie })).status).toBe(401)
  })

  it('ends the session after thirty days', async () => {
    const cookie = await api.signIn(employee)
    api.setTime('2027-01-21T08:00:00Z')
    expect((await api.call(apiRoutes.me, { cookie })).status).toBe(401)
    api.setTime('2026-12-21T08:00:00Z')
  })

  it('answers an unknown user with not found', async () => {
    const userId = '00000000-0000-4000-8000-000000000000'
    expect((await api.call(apiRoutes.signIn, { body: { userId } })).status).toBe(404)
  })
})
