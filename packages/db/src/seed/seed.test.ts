import { checkSchedule, createRulebook, localDate } from '@shifts/domain'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Database } from '../client.js'
import { loadCandidates } from '../load-candidates.js'
import { loadRules } from '../load-rules.js'
import * as t from '../schema.js'
import { createTestDatabase } from '../testing/index.js'
import { anchorWeek, seedDatabase } from './index.js'

type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>
let one: TestDatabase
let two: TestDatabase

const tables = Object.values({
  points: t.points,
  users: t.users,
  employees: t.employees,
  rates: t.rates,
  weeks: t.weeks,
  shifts: t.shifts,
  assignments: t.assignments,
  punches: t.punches,
  noShows: t.noShows,
  holidays: t.holidays,
  timeOff: t.timeOff,
  demand: t.demandTemplates,
})

/** Every row in a canonical order; the identity column of the journal is left out. */
async function dump(db: Database) {
  const rows: string[][] = []
  for (const table of tables) {
    const found = await db.select().from(table)
    rows.push(found.map((row) => JSON.stringify({ ...row, seq: undefined })).sort())
  }
  return rows
}

beforeAll(async () => {
  ;[one, two] = await Promise.all([createTestDatabase(), createTestDatabase()])
  await seedDatabase(one.db)
}, 60_000)
afterAll(() => Promise.all([one.drop(), two.drop()]))

describe('seed', () => {
  it('gives identical rows on every run and changes nothing the second time', async () => {
    const [first, second] = await Promise.all([seedDatabase(two.db), seedDatabase(two.db)])
    expect([first, second].sort()).toEqual(['present', 'seeded'])
    expect(await dump(two.db)).toEqual(await dump(one.db))
  }, 60_000)

  it('holds the people and the volume the assignment names', async () => {
    const { db } = one
    const users = await db.select().from(t.users)
    const roles = (role: string) => users.filter((user) => user.role === role).length
    expect([roles('employee'), roles('manager'), roles('accountant')]).toEqual([18, 3, 1])
    const links = await db.select().from(t.employeePoints)
    expect(links.length - 18).toBe(3)
    const employees = await db.select().from(t.employees)
    expect(employees.filter((person) => person.birthDate > '2009-01-01')).toHaveLength(2)
    const shifts = await db.select().from(t.shifts)
    expect(shifts.length).toBeGreaterThan(380)
    expect(shifts.length).toBeLessThan(430)
    const punches = await db.select().from(t.punches)
    expect(punches.length).toBeGreaterThan(650)
    expect(punches.length).toBeLessThan(750)
    const weeks = await db.select().from(t.weeks)
    expect(weeks.filter((week) => week.status === 'draft')).toHaveLength(6)
    expect(weeks.filter((week) => week.weekStart < anchorWeek)).toHaveLength(12)
  })

  it('breaks no rule and leaves no published shift without an outcome', async () => {
    const { db } = one
    const rules = createRulebook(await loadRules(db))
    const assignments = await db.select().from(t.assignments)
    const punches = await db.select().from(t.punches)
    const everyone = await db.select().from(t.employees)
    const around = {
      start: Math.min(...assignments.map((item) => item.startsAt)),
      end: Math.max(...assignments.map((item) => item.endsAt)),
    }
    const employeeIds = everyone.map((person) => person.id)
    const candidates = await loadCandidates(db, { employeeIds, around, date: anchorWeek })
    expect(candidates.flatMap((candidate) => candidate.shifts)).toHaveLength(assignments.length)
    for (const { employee, shifts: held } of candidates) {
      expect(checkSchedule(employee, held, rules)).toEqual([])
    }
    const past = assignments.filter(
      (item) => localDate(item.startsAt, 'Europe/Kyiv') < anchorWeek,
    )
    const unfinished = past.filter(
      (item) => punches.filter((punch) => punch.shiftId === item.shiftId).length < 2,
    )
    expect(unfinished).toEqual([])
  })
})
