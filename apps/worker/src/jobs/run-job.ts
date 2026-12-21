import { jobDataSchemas, jobNameSchema, type JobName } from '@shifts/contracts'
import { withRequestId } from '@shifts/db'
import { UnrecoverableError } from 'bullmq'

export type Processors = Record<JobName, () => Promise<void>>

export interface IncomingJob {
  id?: string | undefined
  name: string
  data: unknown
}

/**
 * Validates a job against the catalogue and runs it under the request id that added it, or under
 * its own id for a scheduled run. A job that can never be valid fails at once, without retries.
 */
export async function runJob(processors: Processors, job: IncomingJob): Promise<void> {
  const name = jobNameSchema.safeParse(job.name)
  if (!name.success) throw new UnrecoverableError(`Unknown job "${job.name}"`)
  const data = jobDataSchemas[name.data].safeParse(job.data)
  if (!data.success) throw new UnrecoverableError(`Invalid data of job "${name.data}"`)
  await withRequestId(data.data.requestId ?? job.id ?? name.data, processors[name.data])
}
