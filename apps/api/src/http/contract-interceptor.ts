import { Readable } from 'node:stream'
import {
  StreamableFile,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common'
import {
  idempotencyKeyHeader,
  idempotencyKeySchema,
  type FieldError,
  type Route,
} from '@shifts/contracts'
import type { Logger } from 'pino'
import { map, type Observable } from 'rxjs'
import type { z } from 'zod'
import { routeKey, type ContractRequest } from './endpoint.js'
import { ProblemError } from './problem.js'

export function routeOf(context: ExecutionContext): Route {
  const route = Reflect.getMetadata(routeKey, context.getHandler()) as Route | undefined
  if (!route) throw new Error('A handler has no route in contracts')
  return route
}

function read(schema: z.ZodType | undefined, value: unknown, place: string, errors: FieldError[]) {
  if (!schema) return undefined
  const result = schema.safeParse(value)
  if (result.success) return result.data
  for (const issue of result.error.issues) {
    errors.push({ path: [place, ...issue.path].join('.'), message: issue.message })
  }
  return undefined
}

/** Checks every request and every answer against the schemas of its route. */
export class ContractInterceptor implements NestInterceptor {
  constructor(private readonly logger: Logger) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const route = routeOf(context)
    const request = context.switchToHttp().getRequest<ContractRequest>()
    const errors: FieldError[] = []
    const body: unknown = request.body
    request.input = {
      params: read(route.params, request.params, 'params', errors),
      query: read(route.query, request.query, 'query', errors),
      body: read(route.body, body, 'body', errors),
    }
    const key = request.headers[idempotencyKeyHeader]
    if (route.idempotent && key !== undefined) {
      request.idempotencyKey = read(idempotencyKeySchema, key, idempotencyKeyHeader, errors) as
        | string
        | undefined
    }
    if (errors.length > 0) throw new ProblemError('validation', { fields: errors })
    return next.handle().pipe(map((value) => this.answer(route, value)))
  }

  private answer(route: Route, value: unknown): unknown {
    if (route.response === 'csv') {
      return new StreamableFile(Readable.from(value as AsyncIterable<string>), {
        type: 'text/csv; charset=utf-8',
        disposition: 'attachment',
      })
    }
    const result = route.response.safeParse(value)
    if (result.success) return result.data
    const issues = result.error.issues.map(({ path, code }) => ({ path: path.join('.'), code }))
    this.logger.error({ path: route.path, issues }, 'response does not match its contract')
    throw new ProblemError('internal')
  }
}
