import { randomUUID } from 'node:crypto'
import { describe, expect, inject, it } from 'vitest'
import { createDatabase, migrateDatabase } from './client.js'
import { loadRules } from './load-rules.js'
import { createDatabaseNamed, dropDatabaseNamed } from './sql/test-database.js'
import './testing/index.js'
import { urlOf } from './testing/url.js'

describe('migrations', () => {
  it('run once when several copies start against an empty database', async () => {
    const adminUrl = inject('postgresUrl')
    const name = `empty_${randomUUID().replaceAll('-', '')}`
    await createDatabaseNamed(adminUrl, name)
    const copies = [1, 2, 3, 4].map(() => createDatabase(urlOf(adminUrl, name)))
    try {
      await Promise.all(copies.map((copy) => migrateDatabase(copy.db)))
      expect(await loadRules(copies[0]!.db)).toHaveLength(20)
    } finally {
      await Promise.all(copies.map((copy) => copy.close()))
      await dropDatabaseNamed(adminUrl, name)
    }
  }, 60_000)
})
