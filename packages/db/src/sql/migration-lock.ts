/**
 * Raw SQL: Drizzle's migrator takes no lock, so copies of a service that start together would
 * create the same tables twice. The lock belongs to the session and needs a connection of its own.
 */
import type { Pool } from 'pg'

const name = 'shifts:migrate'

export async function withMigrationLock(pool: Pool, work: () => Promise<void>): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('select pg_advisory_lock(hashtextextended($1, 0))', [name])
    try {
      await work()
    } finally {
      await client.query('select pg_advisory_unlock(hashtextextended($1, 0))', [name])
    }
  } finally {
    client.release()
  }
}
