import { createLogger } from '@shifts/db'
import { createApp } from './app.js'
import { loadConfig } from './config.js'

const config = loadConfig()
const logger = createLogger({ service: 'api', level: config.LOG_LEVEL })
const app = await createApp({ logger })
app.enableShutdownHooks()
await app.listen(config.API_PORT)
logger.info({ port: config.API_PORT }, 'listening')
