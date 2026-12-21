import { randomUUID } from 'node:crypto'
import {
  idempotencyKeyHeader,
  problemCodes,
  problemSchema,
  problemType,
  requestIdHeader,
  sessionCookie,
  type FieldError,
  type ProblemCode,
  type Route,
  type Violation,
} from '@shifts/contracts'
import pino from 'pino'
import type { z } from 'zod'
import { loadConfig } from './config'

export interface CallInput {
  params?: Record<string, string>
  query?: Record<string, string>
  body?: unknown
}

export interface CallOptions {
  requestId?: string
  token?: string | undefined
  idempotencyKey?: string | undefined
}

export interface Problem {
  code: ProblemCode | 'unavailable'
  violations: Violation[]
  fields: FieldError[]
}

export type Answer<T> =
  | { ok: true; data: T; cookies: string[] }
  | { ok: false; problem: Problem }

export type DataOf<R extends Route> = R['response'] extends z.ZodType
  ? z.output<R['response']>
  : never

let logger: pino.Logger | undefined
const log = () =>
  (logger ??= pino({ level: loadConfig().LOG_LEVEL, base: { service: 'web' } }))

export function addressOf(base: string, route: Route, input: CallInput): URL {
  const path = route.path.replaceAll(/\{(\w+)\}/g, (_, name: string) =>
    encodeURIComponent(input.params?.[name] ?? ''),
  )
  const url = new URL(path.slice(1), base.endsWith('/') ? base : `${base}/`)
  for (const [name, value] of Object.entries(input.query ?? {})) url.searchParams.set(name, value)
  return url
}

const unavailable: { ok: false; problem: Problem } = {
  ok: false,
  problem: { code: 'unavailable', violations: [], fields: [] },
}

async function problemOf(response: Response): Promise<Problem> {
  const parsed = problemSchema.safeParse(await response.json().catch(() => undefined))
  if (!parsed.success) return unavailable.problem
  const { type, violations = [], fields = [] } = parsed.data
  const code = problemCodes.find((item) => problemType(item) === type) ?? 'internal'
  return { code, violations, fields }
}

/** Calls one route of `contracts` and checks the answer against its schema. */
export async function callApi<R extends Route>(
  route: R,
  input: CallInput = {},
  { requestId = randomUUID(), token, idempotencyKey }: CallOptions = {},
): Promise<Answer<DataOf<R>>> {
  const headers = new Headers({ [requestIdHeader]: requestId })
  if (token) headers.set('cookie', `${sessionCookie}=${token}`)
  if (idempotencyKey) headers.set(idempotencyKeyHeader, idempotencyKey)
  if (input.body !== undefined) headers.set('content-type', 'application/json')
  const note = { requestId, method: route.method, route: route.path }
  let response: Response
  try {
    response = await fetch(addressOf(loadConfig().API_URL, route, input), {
      method: route.method.toUpperCase(),
      headers,
      body: input.body === undefined ? null : JSON.stringify(input.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    log().error(note, 'api is unreachable')
    return unavailable
  }
  log().info({ ...note, status: response.status }, 'api call')
  if (!response.ok) return { ok: false, problem: await problemOf(response) }
  if (route.response === 'csv') return unavailable
  const parsed = route.response.safeParse(await response.json().catch(() => undefined))
  if (!parsed.success) {
    log().error(note, 'answer does not match its contract')
    return unavailable
  }
  return { ok: true, data: parsed.data as DataOf<R>, cookies: response.headers.getSetCookie() }
}

/** A file of the API, streamed on without being held in memory. */
export async function download(
  route: Route,
  input: CallInput,
  fileName: string,
  token: string | undefined,
): Promise<Response> {
  const requestId = randomUUID()
  const headers = new Headers({ [requestIdHeader]: requestId })
  if (token) headers.set('cookie', `${sessionCookie}=${token}`)
  const note = { requestId, method: route.method, route: route.path }
  let response: Response
  try {
    response = await fetch(addressOf(loadConfig().API_URL, route, input), {
      headers,
      cache: 'no-store',
    })
  } catch {
    log().error(note, 'api is unreachable')
    return new Response(null, { status: 503 })
  }
  log().info({ ...note, status: response.status }, 'api call')
  if (!response.ok) return new Response(null, { status: response.status })
  return new Response(response.body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${fileName}"`,
    },
  })
}
