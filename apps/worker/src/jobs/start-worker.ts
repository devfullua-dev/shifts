import { jobQueueName, jobQueuePrefix } from '@shifts/contracts'
import type { createLogger } from '@shifts/db'
import { Worker, type ConnectionOptions } from 'bullmq'
import { runJob, type Processors } from './run-job.js'

export interface WorkerSetup {
  connection: ConnectionOptions
  processors: Processors
  logger: ReturnType<typeof createLogger>
}

/** Only the error class and code are logged: driver messages carry query parameters. */
export function describeError(error: unknown): { name: string; code?: string } {
  if (!(error instanceof Error)) return { name: 'unknown' }
  const cause = error.cause instanceof Error ? error.cause : error
  const code = 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined
  return { name: error.name, ...(code === undefined ? {} : { code }) }
}

export function startWorker({ connection, processors, logger }: WorkerSetup): Worker {
  const worker = new Worker(jobQueueName, (job) => runJob(processors, job), {
    connection,
    prefix: jobQueuePrefix,
  })
  worker.on('failed', (job, error) => {
    logger.error({ job: job?.name, jobId: job?.id, error: describeError(error) }, 'job failed')
  })
  worker.on('error', (error) => {
    logger.error({ error: describeError(error) }, 'worker connection error')
  })
  return worker
}
