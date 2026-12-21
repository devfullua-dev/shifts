import { randomUUID } from 'node:crypto'
import { jobNameSchema, type JobName } from '@shifts/contracts'
import { noShows, notifications, punches, swaps } from '@shifts/db'
import { createTestDatabase } from '@shifts/db/testing'
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis'
import type { Worker } from 'bullmq'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { apiQueue } from '../testing/api-queue.js'
import {
  hour,
  minutes,
  seedEmployee,
  seedPoint,
  seedPunch,
  seedShift,
  shiftStart,
  testContext,
} from '../testing/fixtures.js'
import { createProcessors } from './processors.js'
import { startWorker } from './start-worker.js'

// A Redis of its own: these tests run `FLUSHALL`.
let redis: StartedRedisContainer
let database: Awaited<ReturnType<typeof createTestDatabase>>
let api: ReturnType<typeof apiQueue>
let time: ReturnType<typeof testContext>
const workers: Worker[] = []

const connection = () => ({ host: redis.getHost(), port: redis.getPort() })

const start = async (copies: number) => {
  for (let copy = 0; copy < copies; copy += 1) {
    const worker = startWorker({
      connection: connection(),
      processors: createProcessors(time.context),
      logger: time.context.logger,
    })
    await worker.waitUntilReady()
    workers.push(worker)
  }
}

const stop = async () => {
  await Promise.all(workers.splice(0).map((worker) => worker.close()))
}

beforeAll(async () => {
  ;[redis, database] = await Promise.all([
    new RedisContainer('redis:8.4-alpine').start(),
    createTestDatabase(),
  ])
  time = testContext(database.db, shiftStart)
  api = apiQueue(connection())
  await api.ready()
}, 120_000)

afterAll(async () => {
  await stop()
  await api.close()
  await database.drop()
  await redis.stop()
})

/** A day of one point with everything overdue: a no-show, a forgotten punch-out and a swap. */
async function overdue(day: number) {
  const startsAt = shiftStart + day * 7 * 24 * hour
  const endsAt = startsAt + 8 * hour
  const point = await seedPoint(database.db)
  const [absent, present, colleague] = [
    await seedEmployee(database.db, point.id),
    await seedEmployee(database.db, point.id),
    await seedEmployee(database.db, point.id),
  ]
  const base = { pointId: point.id, startsAt, endsAt }
  // The missed shift is longer: it has not ended yet, so it is still worth offering.
  const longer = { ...base, endsAt: startsAt + 12 * hour, employeeId: absent }
  const missed = await seedShift(database.db, longer)
  const open = await seedShift(database.db, { ...base, employeeId: present })
  await seedPunch(database.db, open, present, 'in', startsAt)
  const swapId = randomUUID()
  await database.db.insert(swaps).values({
    id: swapId,
    shiftId: open,
    fromEmployeeId: present,
    toEmployeeId: colleague,
    status: 'offered',
    createdAt: startsAt - 24 * hour,
    expiresAt: startsAt - 12 * hour,
  })
  const effects = async () => {
    const userIds = [point.managerId, present, colleague]
    const sent = await database.db
      .select()
      .from(notifications)
      .where(inArray(notifications.userId, userIds))
    return {
      noShows: (await database.db.select().from(noShows).where(eq(noShows.shiftId, missed))).length,
      punchOuts: (
        await database.db
          .select()
          .from(punches)
          .where(and(eq(punches.shiftId, open), eq(punches.kind, 'out')))
      ).length,
      notifications: sent.map((row) => row.kind).sort(),
    }
  }
  return { startsAt, endsAt, effects }
}

// The manager learns of the no-show, both sides of the swap of its expiry, and the colleague
// who may take the released shift gets one digest.
const once = {
  noShows: 1,
  punchOuts: 1,
  notifications: ['free_shifts', 'no_show', 'swap_expired', 'swap_expired'],
}

/** The digest goes last: it reports what the other jobs released. */
const order: JobName[] = ['mark-no-shows', 'auto-punch-out', 'expire-swaps', 'notify-free-shifts']

const runByRequest = async (copies: number) => {
  for (const name of order) {
    const finished = []
    for (let copy = 0; copy < copies; copy += 1) finished.push(await api.add(name, randomUUID()))
    await Promise.all(finished.map((wait) => wait()))
  }
}

const nextCompletion = (name: JobName) =>
  new Promise<void>((resolve) => {
    const listen = (job: { name: string }) => {
      if (job.name !== name) return
      for (const worker of workers) worker.off('completed', listen)
      resolve()
    }
    for (const worker of workers) worker.on('completed', listen)
  })

describe('two copies of the worker', () => {
  it('covers every job of the catalogue', () => {
    expect([...order].sort()).toEqual([...jobNameSchema.options].sort())
  })

  it('do everything once while one copy is stopped', async () => {
    const day = await overdue(0)
    time.moveTo(day.endsAt + 3 * hour)
    await start(1)
    await runByRequest(1)
    expect(await day.effects()).toEqual(once)
    await stop()
  }, 60_000)

  it('do everything once when both run the same jobs', async () => {
    const day = await overdue(1)
    time.moveTo(day.endsAt + 3 * hour)
    await start(2)
    await runByRequest(4)
    expect(await day.effects()).toEqual(once)
    await stop()
  }, 60_000)

  it('restore the work from PostgreSQL after FLUSHALL', async () => {
    const day = await overdue(2)
    time.moveTo(day.startsAt - 24 * hour)
    await start(2)
    await api.upsertSchedulers(100)
    await redis.exec(['redis-cli', 'flushall'])
    time.moveTo(day.endsAt + 3 * hour)
    await api.upsertSchedulers(100)
    for (const name of order) await nextCompletion(name)
    for (const name of order) await nextCompletion(name)
    expect(await day.effects()).toEqual(once)
    await stop()
    await redis.exec(['redis-cli', 'flushall'])
  }, 60_000)

  it('catch up once after both were stopped for 10 minutes', async () => {
    const day = await overdue(3)
    // Everything falls due while no worker runs.
    time.moveTo(day.endsAt + 2 * hour - minutes(5))
    const waiting = [await api.add('mark-no-shows', 'r-1'), await api.add('auto-punch-out', 'r-2')]
    time.moveTo(day.endsAt + 2 * hour + minutes(5))
    await start(2)
    await Promise.all(waiting.map((wait) => wait()))
    await runByRequest(2)
    expect(await day.effects()).toEqual(once)
    await stop()
  }, 60_000)
})
