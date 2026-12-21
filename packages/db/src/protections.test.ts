import { countrySchema, ruleKindSchema } from '@shifts/contracts'
import { createRulebook } from '@shifts/domain'
import { eq, inArray } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRules } from './load-rules.js'
import { lockScheduleRows } from './lock-schedule-rows.js'
import * as t from './schema.js'
import { createTestDatabase } from './testing/index.js'

let database: Awaited<ReturnType<typeof createTestDatabase>>

const hour = 3_600_000
const monday = Date.parse('2026-12-21T06:00:00Z')
const ids = { point: randomUUID(), week: randomUUID(), first: randomUUID(), second: randomUUID() }

/** PostgreSQL error code and constraint, which Drizzle keeps in the cause. */
async function failureOf(work: PromiseLike<unknown>) {
  try {
    await work
  } catch (error) {
    const { code, constraint } = (error as { cause: { code: string; constraint: string } }).cause
    return { code, constraint }
  }
  throw new Error('The database accepted the statement')
}

async function addShift(from: number, to: number) {
  const row = { id: randomUUID(), startsAt: monday + from * hour, endsAt: monday + to * hour }
  await database.db
    .insert(t.shifts)
    .values({ ...row, weekId: ids.week, pointId: ids.point, position: 'barista', urgent: false })
  return row
}

const assign = (shift: Awaited<ReturnType<typeof addShift>>, employeeId: string) =>
  database.db.insert(t.assignments).values({
    shiftId: shift.id,
    employeeId,
    startsAt: shift.startsAt,
    endsAt: shift.endsAt,
    assignedAt: monday,
  })

beforeAll(async () => {
  database = await createTestDatabase()
  const { db } = database
  await db.insert(t.points).values({
    id: ids.point,
    code: 'podil',
    name: 'Podil',
    country: 'UA',
    timeZone: 'Europe/Kyiv',
    currency: 'UAH',
  })
  for (const id of [ids.first, ids.second]) {
    await db.insert(t.users).values({ id, name: id, role: 'employee', locale: 'uk' })
    await db
      .insert(t.employees)
      .values({ id, birthDate: '2000-01-01', contractWeekMinutes: 2400, pinHash: id })
  }
  await db
    .insert(t.weeks)
    .values({ id: ids.week, pointId: ids.point, weekStart: '2026-12-21', status: 'draft' })
})

afterAll(() => database.drop())

describe('assignments', () => {
  it('allows one employee per shift', async () => {
    const shift = await addShift(0, 8)
    await assign(shift, ids.first)
    await expect(failureOf(assign(shift, ids.second))).resolves.toMatchObject({ code: '23505' })
  })

  it('rejects overlapping shifts of one employee and accepts adjacent ones', async () => {
    const [morning, overlapping, adjacent] = [
      await addShift(24, 32),
      await addShift(31, 36),
      await addShift(32, 36),
    ]
    await assign(morning, ids.first)
    await assign(adjacent, ids.first)
    await assign(overlapping, ids.second)
    await expect(
      failureOf(
        database.db
          .update(t.assignments)
          .set({ employeeId: ids.first })
          .where(eq(t.assignments.shiftId, overlapping.id)),
      ),
    ).resolves.toEqual({ code: '23P01', constraint: 'assignments_no_overlap' })
  })

  it('rejects moving a shift onto another one of the same employee', async () => {
    const [early, late] = [await addShift(48, 52), await addShift(56, 60)]
    await assign(early, ids.first)
    await assign(late, ids.first)
    const moved = database.db
      .update(t.shifts)
      .set({ startsAt: monday + 50 * hour })
      .where(eq(t.shifts.id, late.id))
    await expect(failureOf(moved)).resolves.toMatchObject({ code: '23P01' })
  })

  it('swaps two overlapping shifts in one statement', async () => {
    const [a, b] = [await addShift(72, 80), await addShift(74, 82)]
    await assign(a, ids.first)
    await assign(b, ids.second)
    const pair = [a.id, b.id]
    await database.db.transaction(async (tx) => {
      const rows = await tx.select().from(t.assignments).where(inArray(t.assignments.shiftId, pair))
      await tx.delete(t.assignments).where(inArray(t.assignments.shiftId, pair))
      await tx.insert(t.assignments).values(
        rows.map((row) => ({
          ...row,
          employeeId: row.employeeId === ids.first ? ids.second : ids.first,
        })),
      )
    })
    const [swapped] = await database.db
      .select()
      .from(t.assignments)
      .where(eq(t.assignments.shiftId, a.id))
    expect(swapped).toMatchObject({ employeeId: ids.second, startsAt: a.startsAt })
  })
})

describe('punch journal', () => {
  it('can only be appended to', async () => {
    const shift = await addShift(96, 104)
    const punch = {
      id: randomUUID(),
      shiftId: shift.id,
      employeeId: ids.first,
      kind: 'in' as const,
      at: shift.startsAt + 123,
      source: 'kiosk' as const,
      earlyApproved: false,
      createdAt: shift.startsAt,
      requestId: 'r',
    }
    await database.db.insert(t.punches).values(punch)
    const rejected = { code: '23001', constraint: 'punches_append_only' }
    const update = database.db.update(t.punches).set({ at: monday })
    await expect(failureOf(update)).resolves.toEqual(rejected)
    await expect(failureOf(database.db.delete(t.punches))).resolves.toEqual(rejected)
    const [stored] = await database.db.select().from(t.punches)
    expect(stored?.at).toBe(punch.at)

    const repeated = database.db.insert(t.punches).values({ ...punch, id: randomUUID() })
    await expect(failureOf(repeated)).resolves.toMatchObject({ constraint: 'punches_once' })
    const unexplained = database.db
      .insert(t.punches)
      .values({ ...punch, id: randomUUID(), source: 'manager', reason: ' ' })
    await expect(failureOf(unexplained)).resolves.toMatchObject({
      constraint: 'punches_manager_reason',
    })
  })
})

describe('closed payslip', () => {
  it('cannot be changed, extended or reopened', async () => {
    const { db } = database
    const [period, payslip] = [randomUUID(), randomUUID()]
    await db.insert(t.payPeriods).values({ id: period, pointId: ids.point, month: '2026-11' })
    await db
      .insert(t.payslips)
      .values({ id: payslip, periodId: period, employeeId: ids.first, snapshotVersion: 1 })
    const line = { payslipId: payslip, category: 'base' as const, minutes: 60, amount: 100 }
    await db.insert(t.payslipLines).values({ ...line, position: 0 })
    await db.update(t.payPeriods).set({ closedAt: monday, closedBy: ids.first })

    const rejected = { code: '23001', constraint: 'closed_period' }
    const attempts = [
      db.update(t.payslipLines).set({ amount: 1 }),
      db.delete(t.payslipLines),
      db.update(t.payslips).set({ snapshotVersion: 2 }),
      db.delete(t.payslips),
      db.insert(t.payslipLines).values({ ...line, position: 1 }),
      db
        .insert(t.payslips)
        .values({ id: randomUUID(), periodId: period, employeeId: ids.second, snapshotVersion: 1 }),
      db.update(t.payPeriods).set({ closedAt: null, closedBy: null }),
    ]
    for (const attempt of attempts) {
      await expect(failureOf(attempt)).resolves.toEqual(rejected)
    }
    const lines = await db.select().from(t.payslipLines)
    expect(lines).toMatchObject([{ amount: 100 }])
  })
})

describe('stage 1 rules', () => {
  it('has every kind for both countries', async () => {
    const rulebook = createRulebook(await loadRules(database.db))
    for (const kind of ruleKindSchema.options) {
      for (const country of countrySchema.options) {
        expect(rulebook.value(kind, country, '2026-12-21')).toEqual(expect.any(Number))
      }
    }
  })
})

describe('lock order', () => {
  it('lets flows that name the same rows in opposite order finish without a deadlock', async () => {
    const shiftIds = [(await addShift(200, 204)).id, (await addShift(210, 214)).id]
    const employeeIds = [ids.first, ids.second]
    const flow = (people: string[], rows: string[]) =>
      database.db.transaction((tx) => lockScheduleRows(tx, { employeeIds: people, shiftIds: rows }))
    const flows = Array.from({ length: 20 }, (_, index) =>
      index % 2 === 0
        ? flow(employeeIds, shiftIds)
        : flow(employeeIds.toReversed(), shiftIds.toReversed()),
    )
    await expect(Promise.all(flows)).resolves.toHaveLength(20)
  })
})
