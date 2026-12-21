import type { Clock, Database } from '@shifts/db'
import type { Logger } from 'pino'

export interface Jobs {
  /** Never waits for Redis and never fails: the scheduled run covers a lost job. */
  notifyFreeShifts: (requestId: string) => void
}

/** Everything a request needs from outside; tests pass their own database and clock. */
export interface Deps {
  db: Database
  clock: Clock
  logger: Logger
  jobs: Jobs
}

export const depsToken = Symbol('deps')

export const nowOf = (deps: Deps): number => deps.clock.now().getTime()
