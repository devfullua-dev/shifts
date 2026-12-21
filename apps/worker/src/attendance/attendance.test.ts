import { assignments, freeShiftNotices, noShows, notifications, punches, shifts } from '@shifts/db'
import { createTestDatabase } from '@shifts/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  hour,
  minutes,
  seedEmployee,
  seedPoint,
  seedPunch,
  seedShift,
  shiftEnd,
  shiftStart,
  testContext,
} from '../testing/fixtures.js'
import { autoPunchOut } from './auto-punch-out.js'
import { markNoShows } from './mark-no-shows.js'

let database: Awaited<ReturnType<typeof createTestDatabase>>

beforeAll(async () => {
  database = await createTestDatabase()
}, 60_000)

afterAll(async () => {
  await database.drop()
})

const scene = async () => {
  const point = await seedPoint(database.db)
  const employeeId = await seedEmployee(database.db, point.id)
  const colleagueId = await seedEmployee(database.db, point.id)
  return { point, employeeId, colleagueId }
}

const noticesOf = (shiftId: string) =>
  database.db.select().from(freeShiftNotices).where(eq(freeShiftNotices.shiftId, shiftId))

const noShowsOf = (shiftId: string) =>
  database.db.select().from(noShows).where(eq(noShows.shiftId, shiftId))

const managerInbox = (managerId: string) =>
  database.db.select().from(notifications).where(eq(notifications.userId, managerId))

describe('no-show', () => {
  it('releases the shift 30 minutes after its start, exactly once for two copies', async () => {
    const { point, employeeId, colleagueId } = await scene()
    const shiftId = await seedShift(database.db, { pointId: point.id, employeeId })
    const { context, moveTo } = testContext(database.db, shiftStart + minutes(30) - 1)

    await markNoShows(context)
    expect(await noShowsOf(shiftId)).toEqual([])

    moveTo(shiftStart + minutes(30))
    await Promise.all([markNoShows(context), markNoShows(context)])
    await markNoShows(context)

    expect(await noShowsOf(shiftId)).toMatchObject([{ employeeId }])
    expect(await database.db.select().from(assignments).where(eq(assignments.shiftId, shiftId))).toEqual([])
    expect(await database.db.select().from(shifts).where(eq(shifts.id, shiftId))).toMatchObject([{ urgent: true }])
    expect(await managerInbox(point.managerId)).toMatchObject([
      { kind: 'no_show', payload: { shiftId, employeeId } },
    ])
    expect((await noticesOf(shiftId)).map((notice) => notice.userId)).toEqual([colleagueId])
  })

  it('leaves alone a punched-in employee and a draft week', async () => {
    const { point, employeeId, colleagueId } = await scene()
    const punched = await seedShift(database.db, { pointId: point.id, employeeId })
    await seedPunch(database.db, punched, employeeId, 'in', shiftStart)
    const draftPoint = await seedPoint(database.db)
    const draft = await seedShift(database.db, {
      pointId: draftPoint.id,
      employeeId: colleagueId,
      published: false,
    })

    await markNoShows(testContext(database.db, shiftStart + hour).context)

    expect(await noShowsOf(punched)).toEqual([])
    expect(await noShowsOf(draft)).toEqual([])
  })

  it('gives somebody who took a started shift 30 minutes from then', async () => {
    const { point, employeeId } = await scene()
    const assignedAt = shiftStart + hour
    const shiftId = await seedShift(database.db, { pointId: point.id, employeeId, assignedAt })
    const { context, moveTo } = testContext(database.db, assignedAt + minutes(29))

    await markNoShows(context)
    expect(await noShowsOf(shiftId)).toEqual([])

    moveTo(assignedAt + minutes(30))
    await markNoShows(context)
    expect(await noShowsOf(shiftId)).toHaveLength(1)
  })
})

describe('automatic punch-out', () => {
  const outPunches = async (shiftId: string) =>
    (await database.db.select().from(punches).where(eq(punches.shiftId, shiftId))).filter(
      (punch) => punch.kind === 'out',
    )

  it('adds one punch-out at the shift end two hours after it', async () => {
    const { point, employeeId } = await scene()
    const shiftId = await seedShift(database.db, { pointId: point.id, employeeId })
    await seedPunch(database.db, shiftId, employeeId, 'in', shiftStart)
    const { context, moveTo } = testContext(database.db, shiftEnd + 2 * hour - 1)

    await autoPunchOut(context)
    expect(await outPunches(shiftId)).toEqual([])

    moveTo(shiftEnd + 2 * hour)
    await Promise.all([autoPunchOut(context), autoPunchOut(context)])

    expect(await outPunches(shiftId)).toMatchObject([{ source: 'auto', at: shiftEnd }])
  })

  it('does nothing when the employee punched out', async () => {
    const { point, employeeId } = await scene()
    const shiftId = await seedShift(database.db, { pointId: point.id, employeeId })
    await seedPunch(database.db, shiftId, employeeId, 'in', shiftStart)
    await seedPunch(database.db, shiftId, employeeId, 'out', shiftEnd)

    await autoPunchOut(testContext(database.db, shiftEnd + 3 * hour).context)

    expect(await outPunches(shiftId)).toMatchObject([{ source: 'kiosk' }])
  })
})
