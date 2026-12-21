import type { INestApplication } from '@nestjs/common'
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import {
  apiRoutes,
  idempotencyKeyHeader,
  problemSchema,
  type Problem,
  type Route,
} from '@shifts/contracts'
import {
  createDatabase,
  createLogger,
  migrateDatabase,
  systemClock,
  type Database,
} from '@shifts/db'
import { createApp } from '../app.js'

export interface Call {
  params?: Record<string, string>
  query?: Record<string, string>
  body?: unknown
  cookie?: string | undefined
  key?: string
}

export interface Answer {
  status: number
  body: unknown
  problem: Problem | undefined
  cookie: string
}

export interface TestApi {
  db: Database
  call: (route: Route, options?: Call) => Promise<Answer>
  setTime: (value: string) => void
  signIn: (userId: string) => Promise<string>
  stop: () => Promise<void>
}

/** A real API over a real PostgreSQL with a clock the test sets. Any 5xx fails the test. */
export async function startApi(startAt: string): Promise<TestApi> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    'postgres:17.10-alpine',
  ).start()
  const connection = createDatabase(container.getConnectionUri())
  const db: Database = connection.db
  await migrateDatabase(db)
  let time = Date.parse(startAt)
  const clock = {
    now: () => {
      const date = systemClock.now()
      date.setTime(time)
      return date
    },
  }
  const errors: string[] = []
  const logger = createLogger(
    { service: 'api', level: 'error' },
    { write: (line) => errors.push(line) },
  )
  const app: INestApplication = await createApp({ db, clock, logger })
  await app.listen(0, '127.0.0.1')
  const url = await app.getUrl()

  async function call(route: Route, options: Call = {}): Promise<Answer> {
    const path = route.path.replaceAll(/\{(\w+)\}/g, (_, name: string) => options.params![name]!)
    const query = options.query ? `?${new URLSearchParams(options.query).toString()}` : ''
    const response = await fetch(`${url}${path}${query}`, {
      method: route.method.toUpperCase(),
      headers: {
        ...(options.body !== undefined && { 'content-type': 'application/json' }),
        ...(options.cookie && { cookie: options.cookie }),
        ...(options.key && { [idempotencyKeyHeader]: options.key }),
      },
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
    })
    if (response.status >= 500) throw new Error(`${path} ${response.status}: ${errors.join('')}`)
    const text = await response.text()
    const json = response.headers.get('content-type')?.includes('json')
    const body: unknown = json ? JSON.parse(text) : text
    return {
      status: response.status,
      body,
      problem: response.ok ? undefined : problemSchema.parse(body),
      cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '',
    }
  }

  return {
    db,
    call,
    setTime: (value: string) => {
      time = Date.parse(value)
    },
    signIn: async (userId: string) =>
      (await call(apiRoutes.signIn, { body: { userId } })).cookie,
    stop: async () => {
      await app.close()
      await connection.close()
      await container.stop()
    },
  }
}
