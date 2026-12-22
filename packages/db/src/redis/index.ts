/**
 * The only module that talks to Redis. Nothing here is a source of truth: after `FLUSHALL` or
 * during an outage everything is rebuilt from PostgreSQL.
 */
import { jobQueuePrefix } from '@shifts/contracts'
import { Redis, type RedisOptions } from 'ioredis'
import type { z } from 'zod'

/**
 * Bumped whenever a cached value changes shape or a data migration changes what is cached: entries of
 * an older release then sit under another prefix, are never read and expire by their own TTL. The
 * value of a key is only checked against its schema, which cannot see rows that are missing.
 */
export const cacheVersion = 'v2'
export const cachePrefix = `shifts:cache:${cacheVersion}:`
/** BullMQ appends `:<queue>:...`, so queue keys stay under `shifts:bull:`. */
export const queuePrefix = jobQueuePrefix

export type OnRedisError = (error: Error) => void
type Limits = Pick<RedisOptions, 'maxRetriesPerRequest' | 'commandTimeout'>

function connect(url: string, onError: OnRedisError, options: Limits): Redis {
  const redis = new Redis(url, options)
  redis.on('error', onError)
  return redis
}

/** For the BullMQ `Queue` and the cache: a request must not wait for a Redis that is away. */
export const createRedis = (url: string, onError: OnRedisError): Redis =>
  connect(url, onError, { maxRetriesPerRequest: 1, commandTimeout: 1000 })

/** For the BullMQ `Worker`, which waits for Redis to come back. */
export const createWorkerRedis = (url: string, onError: OnRedisError): Redis =>
  connect(url, onError, { maxRetriesPerRequest: null })

export function createCache(redis: Redis, onError: OnRedisError) {
  const inFlight = new Map<string, Promise<unknown>>()

  async function attempt<T>(command: () => Promise<T>): Promise<T | undefined> {
    try {
      return await command()
    } catch (error) {
      onError(error as Error)
      return undefined
    }
  }

  async function read<T extends z.ZodType>(key: string, schema: T): Promise<z.output<T> | undefined> {
    const text = await attempt(() => redis.get(cachePrefix + key))
    if (typeof text !== 'string') return undefined
    try {
      return schema.safeParse(JSON.parse(text)).data
    } catch (error) {
      onError(error as Error)
      return undefined
    }
  }

  return {
    read,
    async write(key: string, value: unknown, ttlSeconds: number): Promise<void> {
      if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
        throw new RangeError(`A cache entry needs a positive TTL, got ${ttlSeconds}`)
      }
      await attempt(() => redis.set(cachePrefix + key, JSON.stringify(value), 'EX', ttlSeconds))
    },
    async invalidate(...keys: string[]): Promise<void> {
      if (keys.length === 0) return
      await attempt(() => redis.del(keys.map((key) => cachePrefix + key)))
    },
    /** The cached value, or one `load` shared by all callers that miss at the same time. */
    remember<T extends z.ZodType>(
      key: string,
      schema: T,
      ttlSeconds: number,
      load: () => Promise<z.output<T>>,
    ): Promise<z.output<T>> {
      const running = inFlight.get(key)
      if (running) return running as Promise<z.output<T>>
      const work = (async () => {
        const cached = await read(key, schema)
        if (cached !== undefined) return cached
        const value = await load()
        await this.write(key, value, ttlSeconds)
        return value
      })().finally(() => inFlight.delete(key))
      inFlight.set(key, work)
      return work
    },
  }
}

export type Cache = ReturnType<typeof createCache>
