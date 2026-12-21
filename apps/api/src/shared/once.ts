import { createHash } from 'node:crypto'
import { idempotencyKeys, type Database, type Transaction } from '@shifts/db'
import { and, eq } from 'drizzle-orm'
import { ProblemError } from '../http/problem.js'

export interface Attempt {
  userId: string
  /** The `Idempotency-Key` header; without it the request is simply run. */
  key: string | undefined
  route: string
  input: unknown
  now: number
}

/**
 * Runs a change in one transaction, once per key. The key is taken first, before any check of
 * the current state: a concurrent repeat waits on the unique index and then reads the stored
 * answer. A refused change rolls the key back.
 */
export function once<T>(
  db: Database,
  { userId, key, route, input, now }: Attempt,
  run: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    if (key === undefined) return run(tx)
    const digest = createHash('sha256').update(JSON.stringify(input)).digest('hex')
    const mine = and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key))
    const taken = await tx
      .insert(idempotencyKeys)
      .values({
        userId,
        key,
        route,
        fingerprint: digest,
        status: 200,
        response: {},
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key })
    if (taken.length === 0) {
      const [stored] = await tx.select().from(idempotencyKeys).where(mine)
      if (stored?.route !== route || stored.fingerprint !== digest) {
        throw new ProblemError('idempotency_conflict')
      }
      return stored.response as T
    }
    const result = await run(tx)
    await tx.update(idempotencyKeys).set({ response: result }).where(mine)
    return result
  })
}
