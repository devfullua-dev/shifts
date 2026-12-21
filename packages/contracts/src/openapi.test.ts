import { describe, expect, it } from 'vitest'
import { apiRoutes } from './api/routes.js'
import { openApiDocument } from './openapi.js'
import { weekStartSchema } from './common.js'

describe('API contract', () => {
  it('gives every route its own method and path', () => {
    const operations = Object.values(openApiDocument().paths).flatMap((path) => Object.keys(path))
    expect(operations).toHaveLength(Object.keys(apiRoutes).length)
  })

  it('accepts only a Monday as the start of a week', () => {
    expect(weekStartSchema.safeParse('2026-12-21').success).toBe(true)
    expect(weekStartSchema.safeParse('2026-12-22').success).toBe(false)
    expect(weekStartSchema.safeParse('2026-02-30').success).toBe(false)
  })
})
