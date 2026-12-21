import { Controller, type INestApplication } from '@nestjs/common'
import { defineRoute, problemSchema, requestIdHeader } from '@shifts/contracts'
import { createDatabase, createLogger, currentRequestId, systemClock } from '@shifts/db'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createApp } from './app.js'
import { Endpoint, Input } from './http/endpoint.js'

const echo = defineRoute({
  method: 'post',
  path: '/echo/{name}',
  access: 'public',
  params: z.strictObject({ name: z.string().max(10) }),
  body: z.strictObject({ count: z.int() }),
  response: z.strictObject({ requestId: z.string(), count: z.int() }),
})
const broken = defineRoute({
  method: 'get',
  path: '/broken',
  access: 'public',
  response: z.strictObject({ count: z.int() }),
})

@Controller()
class ProbeController {
  @Endpoint(echo)
  echo(@Input() input: { body: { count: number } }) {
    return { requestId: currentRequestId(), count: input.body.count }
  }

  @Endpoint(broken)
  broken() {
    return { count: 1, secret: 'leak' }
  }
}

const lines: string[] = []
const logger = createLogger({ service: 'api', level: 'info' }, { write: (line) => lines.push(line) })
let app: INestApplication
let url = ''

beforeAll(async () => {
  // Nothing here reads the database, so the pool never connects.
  const { db } = createDatabase('postgres://nobody@127.0.0.1:1/none', () => undefined)
  app = await createApp({ logger, db, clock: systemClock, jobs: { notifyFreeShifts: () => undefined }, controllers: [ProbeController] })
  await app.listen(0, '127.0.0.1')
  url = await app.getUrl()
})
afterAll(async () => {
  await app.close()
})

const post = (path: string, body: string, headers: Record<string, string> = {}) =>
  fetch(`${url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  })

const problemOf = async (response: Response) => {
  expect(response.headers.get('content-type')).toContain('application/problem+json')
  return problemSchema.parse(await response.json())
}

describe('api shell', () => {
  it('answers the health check', async () => {
    const response = await fetch(`${url}/health`)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('carries the request id into the handler and back', async () => {
    const response = await post('/echo/a', '{"count":2}', { [requestIdHeader]: 'web-request-1' })
    expect(await response.json()).toEqual({ requestId: 'web-request-1', count: 2 })
    expect(response.headers.get(requestIdHeader)).toBe('web-request-1')
  })

  it('replaces a request id that does not look like one', async () => {
    const response = await post('/echo/a', '{"count":2}', { [requestIdHeader]: 'no spaces here' })
    expect(response.headers.get(requestIdHeader)).not.toBe('no spaces here')
  })

  it('lists the fields a request gets wrong', async () => {
    const response = await post('/echo/a', '{"count":"2","extra":1}')
    expect(response.status).toBe(400)
    const problem = await problemOf(response)
    expect(problem.fields?.map((field) => field.path)).toEqual(['body.count', 'body'])
  })

  it.each([
    ['broken JSON', '/echo/a', '{', 400],
    ['a body over the limit', '/echo/a', JSON.stringify({ pad: 'x'.repeat(70_000) }), 413],
    ['an unknown route', '/nothing', '{}', 404],
  ])('answers %s with a problem', async (_name, path, body, status) => {
    const response = await post(path, body)
    expect(response.status).toBe(status)
    expect((await problemOf(response)).status).toBe(status)
  })

  it('turns an answer outside its contract into 500 and logs it without the address', async () => {
    const response = await fetch(`${url}/broken?pin=secret-in-address`)
    expect(response.status).toBe(500)
    expect((await problemOf(response)).type).toBe('urn:shifts:problem:internal')
    const log = lines.join('')
    expect(log).toContain('response does not match its contract')
    expect(log).not.toContain('secret-in-address')
    expect(log).not.toContain('leak')
  })
})
