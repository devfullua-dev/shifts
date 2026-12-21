import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { pino, type DestinationStream, type Logger } from 'pino'

const requestContext = new AsyncLocalStorage<string>()
const processRequestId = randomUUID()

export const currentRequestId = (): string => requestContext.getStore() ?? processRequestId

export function withRequestId<T>(requestId: string, run: () => T): T {
  return requestContext.run(requestId, run)
}

export interface LoggerOptions {
  service: string
  level: string
}

export function createLogger(options: LoggerOptions, destination?: DestinationStream): Logger {
  return pino(
    {
      level: options.level,
      base: { service: options.service },
      mixin: () => ({ requestId: currentRequestId() }),
    },
    destination,
  )
}
