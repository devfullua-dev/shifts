import { currentRequestId } from '@shifts/db'
import { UnrecoverableError } from 'bullmq'
import { describe, expect, it } from 'vitest'
import { runJob, type Processors } from './run-job.js'
import { describeError } from './describe-error.js'

const recorder = () => {
  const runs: string[] = []
  const run = (name: string) => () => {
    runs.push(`${name} ${currentRequestId()}`)
    return Promise.resolve()
  }
  const processors: Processors = {
    'mark-no-shows': run('mark-no-shows'),
    'auto-punch-out': run('auto-punch-out'),
    'expire-swaps': run('expire-swaps'),
    'notify-free-shifts': run('notify-free-shifts'),
  }
  return { runs, processors }
}

describe('job execution', () => {
  it('runs under the request id of the job, or under its own id when scheduled', async () => {
    const { runs, processors } = recorder()
    await runJob(processors, { id: '1', name: 'expire-swaps', data: { requestId: 'r-1' } })
    await runJob(processors, { id: 'repeat-2', name: 'mark-no-shows', data: {} })
    expect(runs).toEqual(['expire-swaps r-1', 'mark-no-shows repeat-2'])
  })

  it.each([
    { name: 'drop-database', data: {} },
    { name: 'expire-swaps', data: { requestId: '' } },
    { name: 'expire-swaps', data: null },
  ])('fails $name with $data for good without running anything', async (job) => {
    const { runs, processors } = recorder()
    await expect(runJob(processors, job)).rejects.toBeInstanceOf(UnrecoverableError)
    expect(runs).toEqual([])
  })

  it('describes an error without its message', () => {
    const cause = Object.assign(new Error('secret value'), { code: '23505' })
    expect(describeError(new Error('secret query', { cause }))).toEqual({ name: 'Error', code: '23505' })
    expect(describeError('boom')).toEqual({ name: 'unknown' })
  })
})
