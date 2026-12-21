import { z } from 'zod'

/**
 * The job catalogue (ADR 0008). Only `api` adds jobs and job schedulers, only `worker` runs them.
 * Every job is a sweep over PostgreSQL: it carries no work of its own, so a lost, repeated or
 * late job changes nothing but the moment the work is done.
 */
export const jobQueueName = 'jobs'
/** All queue keys live under `shifts:bull:`. Pass as the `prefix` of both Queue and Worker. */
export const jobQueuePrefix = 'shifts:bull'

export const jobNameSchema = z.enum([
  'mark-no-shows',
  'auto-punch-out',
  'expire-swaps',
  'notify-free-shifts',
])
export type JobName = z.infer<typeof jobNameSchema>

/** `requestId` is set when a request added the job; a scheduled run has none. */
const sweepDataSchema = z.strictObject({ requestId: z.string().min(1).max(200).optional() })

export const jobDataSchemas = {
  'mark-no-shows': sweepDataSchema,
  'auto-punch-out': sweepDataSchema,
  'expire-swaps': sweepDataSchema,
  'notify-free-shifts': sweepDataSchema,
} satisfies Record<JobName, z.ZodType>

export type JobData<Name extends JobName> = z.infer<(typeof jobDataSchemas)[Name]>

/** Options of every added job and scheduler template. */
export const jobOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 1000 },
} as const

/**
 * Upsert each with `queue.upsertJobScheduler(name, { every }, { name, data: {}, opts: jobOptions })`
 * at start and again periodically: `FLUSHALL` removes schedulers, and only `api` may restore them.
 */
export const jobSchedulers: readonly { name: JobName; every: number }[] = [
  { name: 'mark-no-shows', every: 30_000 },
  { name: 'auto-punch-out', every: 60_000 },
  { name: 'expire-swaps', every: 60_000 },
  { name: 'notify-free-shifts', every: 30_000 },
]

export const schedulerRefreshMs = 30_000
