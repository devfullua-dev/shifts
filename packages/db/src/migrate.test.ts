import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { randomUUID } from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, inject, it } from 'vitest'
import { z } from 'zod'
import { createDatabase, migrateDatabase } from './client.js'
import { loadRules } from './load-rules.js'
import { createDatabaseNamed, dropDatabaseNamed } from './sql/test-database.js'
import './testing/index.js'
import { urlOf } from './testing/url.js'

const rethrow = (error: Error): never => {
  throw error
}

const journalSchema = z.looseObject({ entries: z.array(z.looseObject({ idx: z.int() })) })

describe('migrations', () => {
  it('run once when several copies start against an empty database', async () => {
    const adminUrl = inject('postgresUrl')
    const name = `empty_${randomUUID().replaceAll('-', '')}`
    await createDatabaseNamed(adminUrl, name)
    const copies = [1, 2, 3, 4].map(() => createDatabase(urlOf(adminUrl, name), rethrow))
    try {
      await Promise.all(copies.map((copy) => migrateDatabase(copy.db)))
      expect(await loadRules(copies[0]!.db)).toHaveLength(26)
    } finally {
      await Promise.all(copies.map((copy) => copy.close()))
      await dropDatabaseNamed(adminUrl, name)
    }
  }, 60_000)

  it('adds the stage 2 rules to a database that already holds stage 1', async () => {
    const adminUrl = inject('postgresUrl')
    const name = `upgrade_${randomUUID().replaceAll('-', '')}`
    const stageOne = mkdtempSync(join(tmpdir(), 'stage-one-'))
    const source = fileURLToPath(new URL('./sql/migrations', import.meta.url))
    cpSync(source, stageOne, { recursive: true })
    const journalFile = join(stageOne, 'meta', '_journal.json')
    const journal = journalSchema.parse(JSON.parse(readFileSync(journalFile, 'utf8')))
    const entries = journal.entries.filter((entry) => entry.idx <= 4)
    writeFileSync(journalFile, JSON.stringify({ ...journal, entries }))
    await createDatabaseNamed(adminUrl, name)
    const database = createDatabase(urlOf(adminUrl, name), rethrow)
    try {
      await migrate(database.db, { migrationsFolder: stageOne })
      await migrateDatabase(database.db)
      expect(await loadRules(database.db)).toHaveLength(26)
    } finally {
      await database.close()
      await dropDatabaseNamed(adminUrl, name)
      rmSync(stageOne, { recursive: true })
    }
  }, 60_000)
})
