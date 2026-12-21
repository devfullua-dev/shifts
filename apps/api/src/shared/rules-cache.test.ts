import { cachePrefix, createCache, createRedis, rules } from '@shifts/db'
import { createTestDatabase, testRedisUrl } from '@shifts/db/testing'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cacheRulesIn, loadRulebook, rulesKey, rulesTtlSeconds } from './load.js'

const redis = createRedis(testRedisUrl(), () => undefined)
const cache = createCache(redis, () => undefined)
let database: Awaited<ReturnType<typeof createTestDatabase>>

beforeAll(async () => {
  database = await createTestDatabase()
}, 120_000)
afterAll(async () => {
  cacheRulesIn(undefined)
  // The Redis of the run is shared by test files: leave no key behind.
  await cache.invalidate(rulesKey)
  redis.disconnect()
  await database.drop()
})

const minShift = async () =>
  (await loadRulebook(database.db)).value('min_shift_minutes', 'UA', '2026-12-21')

describe('the rules kept in Redis', () => {
  it('are read once, expire and come back after the cache is lost', async () => {
    cacheRulesIn(cache)
    expect(await minShift()).toBe(240)
    await database.db.update(rules).set({ value: 300 }).where(eq(rules.kind, 'min_shift_minutes'))
    expect(await minShift()).toBe(240)
    const ttl = await redis.ttl(cachePrefix + rulesKey)
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(rulesTtlSeconds)
    // What a lost cache looks like: the key is gone, the next read comes from PostgreSQL.
    await redis.del(cachePrefix + rulesKey)
    expect(await minShift()).toBe(300)
  })

  it('are still read from the database while Redis is away', async () => {
    const lost = createRedis('redis://127.0.0.1:1', () => undefined)
    cacheRulesIn(createCache(lost, () => undefined))
    expect(await minShift()).toBe(300)
    lost.disconnect()
  })
})
