import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import * as schema from './schema.js'
import { withMigrationLock } from './sql/migration-lock.js'

/** The same relative path from `src` and from `dist`. */
const migrationsFolder = fileURLToPath(new URL('../src/sql/migrations', import.meta.url))

/**
 * A connection that rests in the pool is dropped when the server goes away (a restart, a stopped
 * container: error 57P01). The pool must be told what to do with it, or the process dies on an
 * event nobody listens to. The pool opens a new connection on the next query.
 */
export type OnDatabaseError = (error: Error) => void

export function createDatabase(connectionString: string, onError: OnDatabaseError) {
  const pool = new pg.Pool({ connectionString })
  pool.on('error', onError)
  const db = drizzle(pool, { schema, casing: 'snake_case' })
  return { db, close: () => pool.end() }
}

export type Database = ReturnType<typeof createDatabase>['db']
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
/** What a query needs, so the same code runs inside and outside a transaction. */
export type Executor = Database | Transaction

/** Safe to call from every copy at startup: one migrates, the others wait and find it done. */
export const migrateDatabase = (db: Database & { $client: pg.Pool }): Promise<void> =>
  withMigrationLock(db.$client, () => migrate(db, { migrationsFolder }))
