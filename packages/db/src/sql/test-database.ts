/** Raw SQL of the test harness: `CREATE DATABASE` has no builder in Drizzle. */
import pg from 'pg'

export const templateDatabase = 'shifts_template'

async function administer(adminUrl: string, statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl })
  await client.connect()
  try {
    await client.query(statement)
  } finally {
    await client.end()
  }
}

/** `name` comes only from the harness itself, never from input. */
export const createDatabaseNamed = (adminUrl: string, name: string, template?: string) =>
  administer(adminUrl, `CREATE DATABASE "${name}"${template ? ` TEMPLATE "${template}"` : ''}`)

export const dropDatabaseNamed = (adminUrl: string, name: string) =>
  administer(adminUrl, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
