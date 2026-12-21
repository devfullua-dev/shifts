import { apiRoutes, type PeriodDetail, type TimesheetRow } from '@shifts/contracts'
import { employees, hashPin } from '@shifts/db'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addBase, addEmployee, addShift, addUser } from '../testing/fixtures.js'
import { startApi, type TestApi } from '../testing/harness.js'
import { moneyCell, textCell } from './csv.js'

let api: TestApi
let pointId = ''
let shiftId = ''
let employeeId = ''
const cookies = { manager: '', accountant: '' }

beforeAll(async () => {
  api = await startApi('2026-11-30T05:50:00Z')
  const point = await addBase(api.db)
  pointId = point.id
  employeeId = await addEmployee(api.db, '=Zoia', point.id)
  await api.db.update(employees).set({ pinHash: hashPin('4321') }).where(eq(employees.id, employeeId))
  cookies.manager = await api.signIn(await addUser(api.db, 'Marta', 'manager', point.id))
  cookies.accountant = await api.signIn(await addUser(api.db, 'Lidia', 'accountant'))
  shiftId = await addShift(api.db, point.id, '2026-11-30T06:00:00Z', '2026-11-30T14:00:00Z', {
    weekStart: '2026-11-30',
    employeeId,
  })
}, 120_000)
afterAll(async () => {
  await api.stop()
})

const punch = (kind: 'in' | 'out', key: string, pin = '4321') =>
  api.call(apiRoutes.kioskPunch, { params: { pointId }, body: { pin, punch: kind }, key })
const period = async (month: string) => {
  const params = { pointId, month }
  const answer = await api.call(apiRoutes.getPeriod, { params, cookie: cookies.accountant })
  return answer.body as PeriodDetail
}

describe('timesheet and pay', () => {
  it('records punches at server time, once per key', async () => {
    expect((await punch('in', 'punch-in-1', '0000')).status).toBe(401)
    const first = await punch('in', 'punch-in-1')
    const repeat = await punch('in', 'punch-in-1')
    expect(repeat.body).toEqual(first.body)
    expect((await punch('in', 'punch-in-2')).problem?.type).toBe(
      'urn:shifts:problem:punch_not_allowed',
    )
    api.setTime('2026-11-30T14:00:00Z')
    expect((await punch('out', 'punch-out-1')).status).toBe(200)
  })

  it('does not let a worked shift be removed', async () => {
    const params = { pointId, shiftId }
    const answer = await api.call(apiRoutes.deleteShift, { params, cookie: cookies.manager })
    expect(answer.problem?.type).toBe('urn:shifts:problem:conflict')
  })

  it('keeps a closed payslip and carries a later fix as a correction', async () => {
    api.setTime('2026-12-01T09:00:00Z')
    const close = () =>
      api.call(apiRoutes.closePeriod, {
        params: { pointId, month: '2026-11' },
        cookie: cookies.accountant,
      })
    const closed = (await close()).body as PeriodDetail
    // Eight hours from the shift start at 100.00 an hour: the early ten minutes are not paid.
    expect(closed.payslips.map((sheet) => sheet.total)).toEqual([80_000])
    expect((await close()).problem?.type).toBe('urn:shifts:problem:period_closed')

    const fixed = await api.call(apiRoutes.correctAttendance, {
      params: { pointId },
      body: {
        kind: 'punch',
        shiftId,
        employeeId,
        punch: 'out',
        date: '2026-11-30',
        time: '17:00',
        reason: 'left an hour later',
      },
      cookie: cookies.manager,
    })
    expect((fixed.body as TimesheetRow).corrections).toHaveLength(1)
    expect(await period('2026-11')).toEqual(closed)
    const open = await period('2026-12')
    expect(open.payslips.map((sheet) => sheet.lines)).toMatchObject([
      [{ category: 'correction', amount: 10_000 }],
    ])
  })

  it('streams a payslip without letting a name run as a formula', async () => {
    const answer = await api.call(apiRoutes.exportPeriod, {
      params: { pointId, month: '2026-11' },
      cookie: cookies.accountant,
    })
    expect(answer.body).toContain(`"'=Zoia",base,480,800.00,UAH,`)
    expect(textCell('a"b')).toBe('"a""b"')
    expect(moneyCell(-5)).toBe('-0.05')
  })
})
