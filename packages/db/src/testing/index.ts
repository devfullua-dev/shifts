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
  const database = createDatabase(url)
  return {
    ...database,
    url,
    drop: async () => {
      await database.close()
      await dropDatabaseNamed(adminUrl, name)
    },
  }
}

/** Shared by all test files: use unique keys, and never `FLUSHALL` this server. */
export const testRedisUrl = (): string => inject('redisUrl')
