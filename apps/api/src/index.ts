import { createDatabase, createLogger, systemClock } from '@shifts/db'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { startJobs } from './jobs/queue.js'

const config = loadConfig()
const logger = createLogger({ service: 'api', level: config.LOG_LEVEL })
const { db } = createDatabase(config.DATABASE_URL)
const jobs = startJobs(config.REDIS_URL, logger)
const app = await createApp({ logger, db, clock: systemClock, jobs })
app.enableShutdownHooks()
process.once('SIGTERM', () => void jobs.stop())
await app.listen(config.API_PORT)
logger.info({ port: config.API_PORT }, 'listening')
