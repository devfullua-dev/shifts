import { z } from 'zod'
import type { ProblemCode } from './errors.js'

/** Who may call a route: `session` is any signed-in user. */
export type Access = 'public' | 'session' | 'employee' | 'manager' | 'accountant'

export interface Route {
  method: 'get' | 'post' | 'put' | 'delete'
  /** OpenAPI form: `/shifts/{shiftId}`. */
  path: string
  access: Access
  params?: z.ZodType
  query?: z.ZodType
  body?: z.ZodType
  /** `csv` is a streamed `text/csv` download. */
  response: z.ZodType | 'csv'
  /** Errors of this route besides those every route of its access can give. */
  problems?: readonly ProblemCode[]
  /** The request may carry an `Idempotency-Key`; a repeat returns the first answer. */
  idempotent?: boolean
}

export const defineRoute = <const T extends Route>(route: T): T => route

type Parsed<S> = S extends z.ZodType ? z.output<S> : undefined

export interface RouteInput<R extends Route> {
  params: Parsed<R['params']>
  query: Parsed<R['query']>
  body: Parsed<R['body']>
}

export type RouteResult<R extends Route> = R['response'] extends z.ZodType
  ? z.input<R['response']>
  : AsyncIterable<string>

export const idempotencyKeyHeader = 'idempotency-key'
export const requestIdHeader = 'x-request-id'
export const sessionCookie = 'shifts_session'

export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/)
export const requestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/)
