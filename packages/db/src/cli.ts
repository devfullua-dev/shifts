/** `node packages/db/dist/cli.js <database url>`: migrations, then the seed of an empty base. */
import { createDatabase, migrateDatabase } from './client.js'
import { createLogger } from './logger.js'
import { seedDatabase } from './seed/index.js'

const url = process.argv[2]
if (!url) throw new Error('Usage: cli.js <database url>')

const logger = createLogger({ service: 'db', level: 'info' })
const database = createDatabase(url)
try {
  await migrateDatabase(database.db)
  logger.info({ seed: await seedDatabase(database.db) }, 'database is ready')
} finally {
  await database.close()
}
