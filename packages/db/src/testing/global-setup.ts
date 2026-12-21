import { PostgreSqlContainer } from '@testcontainers/postgresql'
import { RedisContainer } from '@testcontainers/redis'
import type { TestProject } from 'vitest/node'
import { createDatabase, migrateDatabase } from '../client.js'
import { createDatabaseNamed, templateDatabase } from '../sql/test-database.js'
import { urlOf } from './url.js'

/** One PostgreSQL and one Redis for the whole run; test files copy a migrated template. */
export async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer('postgres:17.10-alpine')
      .withCommand(['postgres', '-c', 'fsync=off', '-c', 'max_connections=300'])
      .start(),
    new RedisContainer('redis:8.4-alpine').start(),
  ])
  const adminUrl = postgres.getConnectionUri()
  await createDatabaseNamed(adminUrl, templateDatabase)
  const template = createDatabase(urlOf(adminUrl, templateDatabase), (error) => {
    throw error
  })
  await migrateDatabase(template.db)
  await template.close()
  project.provide('postgresUrl', adminUrl)
  project.provide('redisUrl', redis.getConnectionUrl())
  return async () => {
    await Promise.all([postgres.stop(), redis.stop()])
  }
}
