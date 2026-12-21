import {
  jobDataSchemas,
  jobOptions,
  jobQueueName,
  jobQueuePrefix,
  jobSchedulers,
  type JobName,
} from '@shifts/contracts'
import { Queue, QueueEvents, type ConnectionOptions } from 'bullmq'

/**
 * Stands in for `api`, the only application that adds jobs. This is the single place outside
 * `api` that creates a `Queue` (ADR 0008).
 */
export function apiQueue(connection: ConnectionOptions) {
  const options = { connection, prefix: jobQueuePrefix }
  const queue = new Queue(jobQueueName, options)
  const events = new QueueEvents(jobQueueName, options)
  return {
    ready: async () => {
      await events.waitUntilReady()
    },
    /** Adds the job and returns what waits for a worker to finish it. */
    add: async (name: JobName, requestId: string) => {
      const job = await queue.add(name, jobDataSchemas[name].parse({ requestId }), jobOptions)
      return () => job.waitUntilFinished(events)
    },
    /** `every` replaces the catalogue interval so a test does not wait half a minute. */
    upsertSchedulers: async (every: number) => {
      for (const { name } of jobSchedulers) {
        await queue.upsertJobScheduler(name, { every }, { name, data: {}, opts: jobOptions })
      }
    },
    close: async () => {
      await events.close()
      await queue.close()
    },
  }
}
