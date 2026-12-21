import { randomUUID } from 'node:crypto'
import { requestIdHeader, requestIdSchema } from '@shifts/contracts'
import { withRequestId } from '@shifts/db'
import type { NextFunction, Request, Response } from 'express'
import type { Logger } from 'pino'

const routeOf = (request: Request): string => {
  const route = request.route as { path?: unknown } | undefined
  return typeof route?.path === 'string' ? route.path : 'unmatched'
}

/**
 * Keeps the id that came from the web, or makes one, for every log line and job of the request.
 * The log names the route template, never the address: it holds no personal data.
 */
export const requestLog =
  (logger: Logger) =>
  (request: Request, response: Response, next: NextFunction): void => {
    const given = requestIdSchema.safeParse(request.headers[requestIdHeader])
    const requestId = given.success ? given.data : randomUUID()
    response.setHeader(requestIdHeader, requestId)
    withRequestId(requestId, () => {
      response.on('finish', () => {
        withRequestId(requestId, () => {
          const status = response.statusCode
          logger.info({ method: request.method, route: routeOf(request), status }, 'request')
        })
      })
      next()
    })
  }
