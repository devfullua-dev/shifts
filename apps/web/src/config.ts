import { z } from 'zod'

export const webEnvSchema = z.object({
  /** Address of the API (the balancer), reachable from the web server only. */
  API_URL: z.url({ protocol: /^https?$/ }),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
})

export const loadConfig = (): z.output<typeof webEnvSchema> => webEnvSchema.parse(process.env)
