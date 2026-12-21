import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import pg from 'pg'
import { createTestDatabase } from './testing/index.js'

let database: Awaited<ReturnType<typeof createTestDatabase>>

beforeAll(async () => {
  database = await createTestDatabase()
})
afterAll(async () => {
  await database.drop()
})

describe('a connection of the pool that the server drops', () => {
  it('is reported to the owner of the pool and the next query uses a new connection', async () => {
    await database.db.$client.query('select 1')
    const admin = new pg.Client({ connectionString: inject('postgresUrl') })
    await admin.connect()
    await admin.query(
      'select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()',
      [new URL(database.url).pathname.slice(1)],
    )
    await admin.end()
    await expect.poll(() => database.poolErrors.length).toBeGreaterThan(0)
    expect(database.poolErrors[0]).toMatchObject({ code: '57P01' })
    expect((await database.db.$client.query('select 1 as one')).rows).toEqual([{ one: 1 }])
  })
})
