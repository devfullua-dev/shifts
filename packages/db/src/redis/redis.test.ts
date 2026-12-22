import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { testRedisUrl } from '../testing/index.js'
import { cachePrefix, createCache, createRedis, queuePrefix } from './index.js'

const schema = z.strictObject({ n: z.int() })
const errors: Error[] = []
const report = (error: Error) => void errors.push(error)
let redis: ReturnType<typeof createRedis>

beforeAll(() => {
  redis = createRedis(testRedisUrl(), report)
})
afterAll(() => redis.quit())

describe('cache', () => {
  it('stores under its prefix with a TTL and forgets on invalidation', async () => {
    const cache = createCache(redis, report)
    const key = randomUUID()
    await cache.write(key, { n: 1 }, 30)
    expect(await cache.read(key, schema)).toEqual({ n: 1 })
    expect(await redis.ttl(cachePrefix + key)).toBeGreaterThan(0)
    await cache.invalidate(key)
    expect(await cache.read(key, schema)).toBeUndefined()
    await expect(cache.write(key, { n: 1 }, 0)).rejects.toThrow(RangeError)
    expect([cachePrefix, queuePrefix]).toEqual(['shifts:cache:v2:', 'shifts:bull'])
  })

  it('loads once for simultaneous misses and reloads a value of the wrong shape', async () => {
    const cache = createCache(redis, report)
    const key = randomUUID()
    await redis.set(cachePrefix + key, '{"n":"old"}')
    let loads = 0
    const load = () => Promise.resolve({ n: ++loads })
    const values = await Promise.all([1, 2, 3].map(() => cache.remember(key, schema, 30, load)))
    expect(values).toEqual([{ n: 1 }, { n: 1 }, { n: 1 }])
    expect(await cache.remember(key, schema, 30, load)).toEqual({ n: 1 })
  })

  it('answers from the source and reports the error when Redis is away', async () => {
    const away = createRedis('redis://127.0.0.1:1', report)
    const cache = createCache(away, report)
    errors.length = 0
    await expect(cache.remember('k', schema, 30, () => Promise.resolve({ n: 7 }))).resolves.toEqual({
      n: 7,
    })
    expect(errors.length).toBeGreaterThan(0)
    away.disconnect()
  })
})
