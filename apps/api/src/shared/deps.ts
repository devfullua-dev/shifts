import type { Clock, Database } from '@shifts/db'
import type { Logger } from 'pino'

/** Everything a request needs from outside; tests pass their own database and clock. */
export interface Deps {
  db: Database
  clock: Clock
  logger: Logger
}

export const depsToken = Symbol('deps')

export const nowOf = (deps: Deps): number => deps.clock.now().getTime()
