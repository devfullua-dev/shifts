import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { fixedClock, offsetClock, systemClock } from './clock.js'
import { backendEnvShape, parseEnv } from './env.js'
import { createLogger, withRequestId } from './logger.js'

const schema = z.object(backendEnvShape)
const valid = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  LOG_LEVEL: 'info',
}

describe('configuration', () => {
  it('accepts a complete environment', () => {
    expect(parseEnv(schema, valid)).toEqual(valid)
  })

  it.each([
    [{ ...valid, DATABASE_URL: undefined }, 'DATABASE_URL'],
    [{ ...valid, REDIS_URL: 'http://localhost' }, 'REDIS_URL'],
    [{ ...valid, LOG_LEVEL: '' }, 'LOG_LEVEL'],
  ])('rejects %o', (source, key) => {
    expect(() => parseEnv(schema, source)).toThrow(key)
  })
})

describe('logger', () => {
  it('writes JSON with the request id of the current context on every line', async () => {
    const lines: string[] = []
    const logger = createLogger(
      { service: 'test', level: 'info' },
      { write: (line) => void lines.push(line) },
    )
    logger.info('outside')
    await withRequestId('request-1', async () => {
      await Promise.resolve()
      logger.info('inside')
    })
    const [outside, inside] = lines.map((line) => z.record(z.string(), z.unknown()).parse(JSON.parse(line)))
    expect(outside?.requestId).toEqual(expect.any(String))
    expect(inside).toMatchObject({ requestId: 'request-1', service: 'test', msg: 'inside' })
  })
})

describe('clock', () => {
  it('moves only when a whole number of milliseconds is configured', () => {
    expect(parseEnv(schema, valid)).not.toHaveProperty('TEST_CLOCK_OFFSET_MS')
    const moved = parseEnv(schema, { ...valid, TEST_CLOCK_OFFSET_MS: '-86400000' })
    expect(moved.TEST_CLOCK_OFFSET_MS).toBe(-86_400_000)
    for (const bad of ['', '1.5', 'tomorrow']) {
      expect(() => parseEnv(schema, { ...valid, TEST_CLOCK_OFFSET_MS: bad })).toThrow(
        'TEST_CLOCK_OFFSET_MS',
      )
    }
    const day = 86_400_000
    const ahead = offsetClock(day).now().getTime() - systemClock.now().getTime()
    expect(Math.abs(ahead - day)).toBeLessThan(1000)
  })

  it('accepts epoch milliseconds or ISO text and rejects anything else', () => {
    const iso = '2026-12-21T06:00:00.000Z'
    expect(fixedClock(Date.parse(iso)).now()).toEqual(fixedClock(iso).now())
    expect(() => fixedClock('yesterday')).toThrow(RangeError)
  })

  it('cannot be changed through the returned value', () => {
    const clockStart = systemClock.now()
    const clock = fixedClock(clockStart)
    clock.now().setTime(0)
    expect(clock.now()).toEqual(clockStart)
  })
})
