import { apiRoutes, type Route } from '@shifts/contracts'
import {
  noShows,
  notifications,
  payPeriods,
  punches,
  shifts,
  swaps,
  swapStatusEnum,
  timeOff,
  timeOffStatusEnum,
} from '@shifts/db'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift, addUser } from './testing/fixtures.js'
import { startApi, type TestApi } from './testing/harness.js'

let api: TestApi
let params: Record<string, string> = {}
const cookies = { employee: '', manager: '', accountant: '' }

const at = (day: number, hour: number) =>
  `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00Z`

/** Every entity in every status and with every flag, side by side in one database. */
beforeAll(async () => {
  api = await startApi('2026-12-21T08:00:00Z')
  const { db } = api
  const point = await addBase(db)
  const employee = await addEmployee(db, 'Olena', point.id)
  const colleague = await addEmployee(db, 'Petro', point.id)
  const manager = await addUser(db, 'Marta', 'manager', point.id)
  const accountant = await addUser(db, 'Lidia', 'accountant')
  cookies.employee = await api.signIn(employee)
  cookies.manager = await api.signIn(manager)
  cookies.accountant = await api.signIn(accountant)

  const add = (day: number, weekStart: string, status: 'draft' | 'published', holder?: string) =>
    addShift(db, point.id, at(day, 6), at(day, 14), {
      weekStart,
      status,
      ...(holder && { employeeId: holder }),
    })
  const published: string[] = []
  for (const day of [14, 15, 16, 17, 18, 19]) {
    published.push(await add(day, '2026-12-14', 'published', employee))
  }
  const [punched, autoClosed, missed, urgent, cancelled, traded] = published as [
    string,
    string,
    string,
    string,
    string,
    string,
  ]
  await add(22, '2026-12-21', 'published')
  await add(28, '2026-12-28', 'draft')
  await add(29, '2026-12-28', 'draft', colleague)

  const punch = (shiftId: string, kind: 'in' | 'out', source: 'kiosk' | 'auto' | 'manager') => ({
    id: randomUUID(),
    shiftId,
    employeeId: employee,
    kind,
    at: Date.parse(at(14, kind === 'in' ? 7 : 14)),
    source,
    earlyApproved: source === 'manager',
    ...(source === 'manager' && { reason: 'checked', createdBy: manager }),
    createdAt: Date.parse(at(14, 15)),
    requestId: 'matrix',
  })
  await db
    .insert(punches)
    .values([
      punch(punched, 'in', 'kiosk'),
      punch(punched, 'out', 'kiosk'),
      punch(punched, 'in', 'manager'),
      punch(autoClosed, 'in', 'kiosk'),
      punch(autoClosed, 'out', 'auto'),
    ])
  await db.insert(noShows).values([
    { shiftId: missed, employeeId: employee, detectedAt: Date.parse(at(16, 7)) },
    { shiftId: urgent, employeeId: colleague, detectedAt: Date.parse(at(17, 7)) },
  ])
  await db.update(shifts).set({ urgent: true }).where(eq(shifts.id, urgent))
  await db.update(shifts).set({ cancelledAt: Date.parse(at(18, 1)) }).where(eq(shifts.id, cancelled))

  for (const [index, status] of swapStatusEnum.enumValues.entries()) {
    await db.insert(swaps).values({
      id: randomUUID(),
      // An open swap is unique per shift, so each status sits on its own one.
      shiftId: published[index % published.length]!,
      fromEmployeeId: employee,
      toEmployeeId: status === 'offered' ? null : colleague,
      returnShiftId: status === 'approved' ? traded : null,
      status,
      createdAt: index,
      expiresAt: Date.parse(at(13, 1)),
    })
  }
  for (const [index, status] of timeOffStatusEnum.enumValues.entries()) {
    const day = `2027-01-0${index + 1}`
    await db.insert(timeOff).values({
      id: randomUUID(),
      employeeId: employee,
      fromDate: day,
      toDate: day,
      status,
      requestedAt: index,
    })
  }
  await db.insert(payPeriods).values([
    { id: randomUUID(), pointId: point.id, month: '2026-11', closedAt: 1, closedBy: accountant },
    { id: randomUUID(), pointId: point.id, month: '2026-12' },
  ])
  const notice = (kind: string, payload: Record<string, unknown>) => ({
    id: randomUUID(),
    userId: employee,
    kind,
    payload,
    dedupeKey: randomUUID(),
    createdAt: 1,
    requestId: 'matrix',
  })
  await db
    .insert(notifications)
    .values([
      notice('no_show', { shiftId: missed, employeeId: employee }),
      notice('free_shifts', { shiftIds: [urgent, cancelled] }),
      notice('schedule_published', { pointId: point.id, weekStart: '2026-12-14' }),
    ])
  params = { pointId: point.id, weekStart: '2026-12-14', month: '2026-12' }
}, 120_000)
afterAll(async () => {
  await api.stop()
})

const reads = (Object.entries(apiRoutes) as [string, Route][]).filter(
  ([, route]) => route.method === 'get',
)

describe('state matrix', () => {
  it.each(reads)('%s answers without a 5xx in every state', async (_name, route) => {
    const cookie =
      route.access === 'public' || route.access === 'session'
        ? cookies.employee
        : cookies[route.access]
    const variants = [
      { weekStart: '2026-12-14', month: '2026-12' },
      { weekStart: '2026-12-21', month: '2026-11' },
      { weekStart: '2026-12-28', month: '2027-01' },
    ]
    for (const variant of variants) {
      const answer = await api.call(route, {
        params: { ...params, ...variant },
        cookie,
        ...(route === apiRoutes.getTimesheet && { query: { from: '2026-11-01', to: '2027-01-31' } }),
      })
      // The harness throws on any 5xx; a read of an existing thing must also succeed.
      expect(answer.status).toBe(200)
    }
  })
})
