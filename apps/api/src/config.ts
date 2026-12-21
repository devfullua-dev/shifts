import { backendEnvShape, parseEnv } from '@shifts/db'
import { z } from 'zod'

export const apiEnvSchema = z.object({
  ...backendEnvShape,
  API_PORT: z.coerce.number().int().min(1).max(65535),
})

export const loadConfig = (): z.output<typeof apiEnvSchema> => parseEnv(apiEnvSchema, process.env)
