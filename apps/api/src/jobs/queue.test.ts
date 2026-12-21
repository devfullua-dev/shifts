import { jobNameSchema } from '@shifts/contracts'
import { createLogger, createRedis, queuePrefix } from '@shifts/db'
import { testRedisUrl } from '@shifts/db/testing'
import { describe, expect, it, vi } from 'vitest'
import { startJobs } from './queue.js'

const logger = createLogger({ service: 'api', level: 'silent' })

describe('job schedules', () => {
  it('registers every job of the catalogue under the queue prefix', async () => {
    const redis = createRedis(testRedisUrl(), () => undefined)
    const stop = startJobs(testRedisUrl(), logger, 200)
    const names = async () => {
      const keys = await redis.keys(`${queuePrefix}:jobs:repeat:*`)
      return jobNameSchema.options.filter((name) => keys.some((key) => key.includes(name)))
    }
    await vi.waitFor(async () => expect(await names()).toEqual(jobNameSchema.options), 10_000)
    await stop()
    redis.disconnect()
  })

  it('does not fail while Redis is away', async () => {
    const stop = startJobs('redis://127.0.0.1:1', logger)
    await expect(stop()).resolves.toBeUndefined()
  })
})
