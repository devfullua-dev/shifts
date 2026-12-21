import { readFileSync } from 'node:fs'
import { parseEnv } from '@shifts/db'
import { describe, expect, it } from 'vitest'
import { workerEnvSchema } from './config.js'

const example = Object.fromEntries(
  readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
)

describe('worker configuration', () => {
  it('is fully covered by .env.example with valid values', () => {
    expect(() => parseEnv(workerEnvSchema, example)).not.toThrow()
  })
})
