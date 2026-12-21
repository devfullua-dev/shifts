import { describe, expect, it } from 'vitest'
import { jobDataSchemas, jobNameSchema, jobQueuePrefix, jobSchedulers } from './jobs.js'

describe('job catalogue', () => {
  it('schedules every job exactly once', () => {
    expect(jobSchedulers.map((scheduler) => scheduler.name).sort()).toEqual(
      [...jobNameSchema.options].sort(),
    )
    expect(jobQueuePrefix).toBe('shifts:bull')
  })

  it.each(jobNameSchema.options)('accepts a request id or nothing for "%s"', (name) => {
    expect(jobDataSchemas[name].parse({ requestId: 'r-1' })).toEqual({ requestId: 'r-1' })
    expect(jobDataSchemas[name].parse({})).toEqual({})
    expect(jobDataSchemas[name].safeParse({ requestId: '' }).success).toBe(false)
    expect(jobDataSchemas[name].safeParse({ shiftId: 'x' }).success).toBe(false)
    expect(jobDataSchemas[name].safeParse(undefined).success).toBe(false)
  })
})
