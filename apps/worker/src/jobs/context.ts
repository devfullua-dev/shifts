import type { createLogger, Clock, Database } from '@shifts/db'
import { describeError } from './describe-error.js'

export interface JobContext {
  db: Database
  clock: Clock
  logger: ReturnType<typeof createLogger>
}

/**
 * Runs every item even when one of them fails, so a broken row cannot hold back the rest.
 * The job still fails afterwards and is retried.
 */
export async function forEachItem<T>(
  context: JobContext,
  items: readonly T[],
  run: (item: T) => Promise<void>,
): Promise<void> {
  let failed = 0
  for (const item of items) {
    try {
      await run(item)
    } catch (error) {
      failed += 1
      context.logger.error({ error: describeError(error) }, 'item failed')
    }
  }
  if (failed > 0) throw new Error(`${failed} of ${items.length} items failed`)
}
