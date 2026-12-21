import { randomUUID } from 'node:crypto'
import { withRequestId, notifications, swaps } from '@shifts/db'
import { createTestDatabase } from '@shifts/db/testing'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  hour,
  seedEmployee,
  seedPoint,
  seedShift,
  shiftStart,
  testContext,
} from '../testing/fixtures.js'
import { expireSwaps } from './expire-swaps.js'

let database: Awaited<ReturnType<typeof createTestDatabase>>

beforeAll(async () => {
  database = await createTestDatabase()
}, 60_000)

afterAll(async () => {
  await database.drop()
})

describe('swap expiry', () => {
  it('expires an open offer once and tells both employees under one request id', async () => {
    const point = await seedPoint(database.db)
    const from = await seedEmployee(database.db, point.id)
    const to = await seedEmployee(database.db, point.id)
    const expiresAt = shiftStart - 12 * hour
    // One shift per offer: two shifts of one employee may not overlap.
    const offer = async (status: 'accepted' | 'approved', startsAt: number) => {
      const endsAt = startsAt + 8 * hour
      const seed = { pointId: point.id, employeeId: from, startsAt, endsAt }
      const shiftId = await seedShift(database.db, seed)
      const id = randomUUID()
      await database.db.insert(swaps).values({
        id,
        shiftId,
        fromEmployeeId: from,
        toEmployeeId: to,
        status,
        createdAt: expiresAt - hour,
        expiresAt,
      })
      return id
    }
    const open = await offer('accepted', shiftStart)
    const decided = await offer('approved', shiftStart + 24 * hour)
    const statusOf = async (id: string) =>
      (await database.db.select().from(swaps).where(eq(swaps.id, id)))[0]?.status
    const { context, moveTo } = testContext(database.db, expiresAt - 1)

    await expireSwaps(context)
    expect(await statusOf(open)).toBe('accepted')

    moveTo(expiresAt)
    await withRequestId('trace-1', () =>
      Promise.all([expireSwaps(context), expireSwaps(context)]),
    )

    expect(await statusOf(open)).toBe('expired')
    expect(await statusOf(decided)).toBe('approved')
    const sent = await database.db
      .select()
      .from(notifications)
      .where(inArray(notifications.userId, [from, to]))
    expect(sent.map((row) => row.userId).sort()).toEqual([from, to].sort())
    expect(sent.map((row) => row.requestId)).toEqual(['trace-1', 'trace-1'])
  })
})
