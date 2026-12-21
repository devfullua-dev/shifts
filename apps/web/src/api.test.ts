import { apiRoutes } from '@shifts/contracts'
import { describe, expect, it } from 'vitest'
import { addressOf } from './api'

describe('address of a route', () => {
  it('fills the path and keeps a prefix of the base', () => {
    const url = addressOf('http://api:3001/v1', apiRoutes.getTimesheet, {
      params: { pointId: 'a/b' },
      query: { from: '2026-12-01', to: '2026-12-31' },
    })
    expect(url.href).toBe(
      'http://api:3001/v1/points/a%2Fb/timesheet?from=2026-12-01&to=2026-12-31',
    )
  })
})
