import { createLogger } from '@shifts/db'
import { loadConfig } from './config.js'

const config = loadConfig()
createLogger({ service: 'worker', level: config.LOG_LEVEL }).info('configuration loaded')
