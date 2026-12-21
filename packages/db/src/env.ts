import { z } from 'zod'

/** Settings shared by every backend process. No defaults: a missing value must stop startup. */
export const backendEnvShape = {
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']),
}

export function parseEnv<T extends z.ZodType>(schema: T, source: unknown): z.output<T> {
  const result = schema.safeParse(source)
  if (result.success) return result.data
  throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`)
}
