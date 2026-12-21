import { createDatabase, createLogger, createWorkerRedis, systemClock } from '@shifts/db'
import { loadConfig } from './config.js'
import { describeError } from './jobs/describe-error.js'
import { createProcessors } from './jobs/processors.js'
import { startWorker } from './jobs/start-worker.js'

const config = loadConfig()
const logger = createLogger({ service: 'worker', level: config.LOG_LEVEL })
const database = createDatabase(config.DATABASE_URL, (error) =>
  logger.warn({ error: describeError(error) }, 'database'),
)
const redis = createWorkerRedis(config.REDIS_URL, (error) => {
  logger.error({ error: describeError(error) }, 'redis error')
})
const context = { db: database.db, clock: systemClock, logger }
const worker = startWorker({ connection: redis, processors: createProcessors(context), logger })
logger.info('worker started')

/** Lets the running job finish; a killed job is picked up again and changes nothing twice. */
async function shutDown(): Promise<void> {
  await worker.close()
  redis.disconnect()
  await database.close()
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void shutDown())
}
