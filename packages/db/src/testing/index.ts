import { randomUUID } from 'node:crypto'
import { inject } from 'vitest'
import { createDatabase } from '../client.js'
import { createDatabaseNamed, dropDatabaseNamed, templateDatabase } from '../sql/test-database.js'
import { urlOf } from './url.js'

declare module 'vitest' {
  export interface ProvidedContext {
    postgresUrl: string
    redisUrl: string
  }
}

/** A migrated database of its own for one test file, on real PostgreSQL. */
export async function createTestDatabase() {
  const adminUrl = inject('postgresUrl')
  const name = `test_${randomUUID().replaceAll('-', '')}`
  await createDatabaseNamed(adminUrl, name, templateDatabase)
  const url = urlOf(adminUrl, name)
  // A server that goes away while a test runs shows up as an error of the pool, kept for the test.
  const poolErrors: Error[] = []
  const database = createDatabase(url, (error) => poolErrors.push(error))
  return {
    ...database,
    url,
    poolErrors,
    drop: async () => {
      await database.close()
      await dropDatabaseNamed(adminUrl, name)
    },
  }
}

/** Shared by all test files: use unique keys, and never `FLUSHALL` this server. */
export const testRedisUrl = (): string => inject('redisUrl')
