/** Raw SQL: Drizzle has no builder for advisory locks. */
import { sql } from 'drizzle-orm'
import type { Transaction } from '../client.js'

/** Held until the transaction ends; a second caller with the same name waits for it. */
export async function lockByName(tx: Transaction, name: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${name}, 0))`)
}
