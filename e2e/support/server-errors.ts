import { execFileSync } from 'node:child_process'

/**
 * A page may hide a failure of the API behind its own error text, so the balancer's log is read
 * after the run, and a 5xx that reached it fails the run.
 */
export default function serverErrors(): void {
  const log = execFileSync(
    'docker',
    ['compose', '-p', 'shifts-e2e', 'logs', '--no-log-prefix', 'lb'],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  const failed = log.split('\n').filter((line) => / 5\d\d upstream=/.test(line))
  if (failed.length > 0) throw new Error(`The server answered 5xx:\n${failed.join('\n')}`)
}
