import {
  jobDataSchemas,
  jobOptions,
  jobQueueName,
  jobSchedulers,
  schedulerRefreshMs,
} from '@shifts/contracts'
import { createRedis, queuePrefix } from '@shifts/db'
import { Queue } from 'bullmq'
import type { Logger } from 'pino'
import { describeError } from '../http/problem-filter.js'

/**
 * The only producer of jobs (ADR 0008). The worker's jobs are sweeps over PostgreSQL: `api`
 * keeps their schedules alive, since `FLUSHALL` removes them, and adds a run for a request that
 * released shifts. No request waits for Redis.
 */
export function startJobs(redisUrl: string, logger: Logger, refreshMs = schedulerRefreshMs) {
  const report = (error: unknown) =>
    logger.warn({ error: describeError(error) }, 'redis is unavailable')
  const redis = createRedis(redisUrl, report)
  const queue = new Queue(jobQueueName, { connection: redis, prefix: queuePrefix })
  queue.on('error', report)

  async function schedule(): Promise<void> {
    try {
      for (const { name, every } of jobSchedulers) {
        const template = { name, data: jobDataSchemas[name].parse({}), opts: jobOptions }
        await queue.upsertJobScheduler(name, { every }, template)
      }
    } catch (error) {
      report(error)
    }
  }

  void schedule()
  const timer = setInterval(() => void schedule(), refreshMs)

  return {
    notifyFreeShifts(requestId: string): void {
      const name = 'notify-free-shifts'
      const data = jobDataSchemas[name].parse({ requestId })
      void queue.add(name, data, jobOptions).catch(report)
    },
    async stop(): Promise<void> {
      clearInterval(timer)
      redis.disconnect()
      await queue.close().catch(report)
    },
  }
}
