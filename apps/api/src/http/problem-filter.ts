import { HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common'
import { problemCatalog, problemType, type Problem, type ProblemCode } from '@shifts/contracts'
import { currentRequestId } from '@shifts/db'
import type { Response } from 'express'
import type { Logger } from 'pino'
import { ProblemError } from './problem.js'

const byHttpStatus: Partial<Record<number, ProblemCode>> = {
  400: 'validation',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  413: 'payload_too_large',
  429: 'too_many_requests',
}

/** Errors of the body parser carry the status they ask for. */
const statusOf = (error: unknown): number | undefined => {
  if (error instanceof HttpException) return error.getStatus()
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined
  return typeof error.status === 'number' ? error.status : undefined
}

const asProblem = (error: unknown): ProblemError => {
  if (error instanceof ProblemError) return error
  const status = statusOf(error)
  if (status === undefined || status >= 500) return new ProblemError('internal')
  return new ProblemError(byHttpStatus[status] ?? 'validation')
}

/** A driver message may repeat query parameters, so only the name, code and frames are logged. */
export const describeError = (error: unknown) => {
  if (!(error instanceof Error)) return { name: typeof error }
  const cause = error.cause instanceof Error ? error.cause : error
  return {
    name: error.name,
    code: 'code' in cause ? cause.code : undefined,
    frames: error.stack?.split('\n').filter((line) => line.startsWith('    at ')),
  }
}

export function sendProblem(response: Response, error: unknown, logger: Logger): void {
  const problem = asProblem(error)
  const { status, title } = problemCatalog[problem.code]
  if (problem.code === 'internal') logger.error({ error: describeError(error) }, 'request failed')
  if (response.headersSent) {
    response.destroy()
    return
  }
  const body: Problem = {
    type: problemType(problem.code),
    title,
    status,
    requestId: currentRequestId(),
    ...problem.details,
  }
  response.status(status).type('application/problem+json').send(JSON.stringify(body))
}

export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(error: unknown, host: ArgumentsHost): void {
    sendProblem(host.switchToHttp().getResponse<Response>(), error, this.logger)
  }
}
