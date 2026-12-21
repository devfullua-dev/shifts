import { randomUUID } from 'node:crypto'
import { assignments, freeShiftNotices, notifications } from '@shifts/db'
import { createTestDatabase } from '@shifts/db/testing'
import { asc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  hour,
  minutes,
  seedEmployee,
  seedPoint,
  seedShift,
  shiftStart,
  testContext,
} from '../testing/fixtures.js'
import { notifyFreeShifts } from './notify-free-shifts.js'

let database: Awaited<ReturnType<typeof createTestDatabase>>

beforeAll(async () => {
  database = await createTestDatabase()
}, 60_000)

afterAll(async () => {
  await database.drop()
})

const now = shiftStart - 48 * hour
const listed = z.object({ shiftIds: z.array(z.string()) })

async function scene() {
  const point = await seedPoint(database.db)
  const userId = await seedEmployee(database.db, point.id)
  let day = 0
  const release = async () => {
    const startsAt = shiftStart + day++ * 24 * hour
    const endsAt = startsAt + 8 * hour
    const shiftId = await seedShift(database.db, { pointId: point.id, startsAt, endsAt })
    await database.db.insert(freeShiftNotices).values({
      id: randomUUID(),
      userId,
      shiftId,
      releasedAt: now,
      requestId: 'release-1',
    })
    return { shiftId, startsAt, endsAt }
  }
  const inbox = () =>
    database.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(asc(notifications.createdAt))
  return { userId, release, inbox }
}

describe('free shift notifications', () => {
  it('groups new shifts and sends at most one in ten minutes, once for two copies', async () => {
    const { release, inbox } = await scene()
    const first = await release()
    const second = await release()
    const { context, moveTo } = testContext(database.db, now)

    await Promise.all([notifyFreeShifts(context), notifyFreeShifts(context)])
    const digest = await inbox()
    expect(digest).toMatchObject([{ kind: 'free_shifts', requestId: 'release-1' }])
    const { payload } = z.object({ payload: listed }).parse(digest[0])
    expect(payload.shiftIds.sort()).toEqual([first.shiftId, second.shiftId].sort())

    const third = await release()
    moveTo(now + minutes(10) - 1)
    await notifyFreeShifts(context)
    expect(await inbox()).toHaveLength(1)

    moveTo(now + minutes(10))
    await Promise.all([notifyFreeShifts(context), notifyFreeShifts(context)])
    const sent = await inbox()
    expect(sent).toHaveLength(2)
    expect(sent[1]?.payload).toEqual({ shiftIds: [third.shiftId] })
  })

  it('does not report a shift that was taken meanwhile', async () => {
    const { userId, release, inbox } = await scene()
    const taken = await release()
    const { shiftId, startsAt, endsAt } = taken
    await database.db
      .insert(assignments)
      .values({ shiftId, employeeId: userId, startsAt, endsAt, assignedAt: now })

    await notifyFreeShifts(testContext(database.db, now).context)

    expect(await inbox()).toEqual([])
    const left = await database.db
      .select()
      .from(freeShiftNotices)
      .where(eq(freeShiftNotices.userId, userId))
    expect(left).toEqual([])
  })
})
