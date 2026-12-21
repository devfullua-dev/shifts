import { backendEnvShape, parseEnv } from '@shifts/db'
import { z } from 'zod'

export const workerEnvSchema = z.object(backendEnvShape)

export const loadConfig = (): z.output<typeof workerEnvSchema> =>
  parseEnv(workerEnvSchema, process.env)
