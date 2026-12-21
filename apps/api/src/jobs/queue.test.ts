import { jobNameSchema, jobQueueName } from '@shifts/contracts'
import { createLogger, createRedis, queuePrefix } from '@shifts/db'
import { testRedisUrl } from '@shifts/db/testing'
import { Queue } from 'bullmq'
import { describe, expect, it, vi } from 'vitest'
import { startJobs } from './queue.js'

const logger = createLogger({ service: 'api', level: 'silent' })

describe('job schedules', () => {
  it('registers every job of the catalogue under the queue prefix', async () => {
    const redis = createRedis(testRedisUrl(), () => undefined)
    const jobs = startJobs(testRedisUrl(), logger, 200)
    const names = async () => {
      const keys = await redis.keys(`${queuePrefix}:jobs:repeat:*`)
      return jobNameSchema.options.filter((name) => keys.some((key) => key.includes(name)))
    }
    await vi.waitFor(async () => expect(await names()).toEqual(jobNameSchema.options), 10_000)
    await jobs.stop()
    redis.disconnect()
  })

  it('adds a free-shift run that carries the request id', async () => {
    const redis = createRedis(testRedisUrl(), () => undefined)
    const queue = new Queue(jobQueueName, { connection: redis, prefix: queuePrefix })
    const jobs = startJobs(testRedisUrl(), logger)
    jobs.notifyFreeShifts('request-of-a-manager')
    await vi.waitFor(async () => {
      const added = await queue.getJobs(['waiting', 'prioritized'])
      expect(added.map((job) => job.data as unknown)).toContainEqual({
        requestId: 'request-of-a-manager',
      })
    }, 10_000)
    await jobs.stop()
    await queue.close()
    redis.disconnect()
  })

  it('does not fail while Redis is away', async () => {
    const jobs = startJobs('redis://127.0.0.1:1', logger)
    expect(() => jobs.notifyFreeShifts('lost')).not.toThrow()
    await expect(jobs.stop()).resolves.toBeUndefined()
  })
})
