import { describe, expect, it } from 'vitest'
import { jobNotificationSchema } from './jobs-notifications.js'

const id = '00000000-0000-4000-8000-000000000000'

describe('notifications written by the worker', () => {
  it.each([
    { kind: 'no_show', payload: { shiftId: id, employeeId: id } },
    { kind: 'swap_expired', payload: { swapId: id, shiftId: id } },
    { kind: 'free_shifts', payload: { shiftIds: [id] } },
  ])('accepts $kind', (notification) => {
    expect(jobNotificationSchema.parse(notification)).toEqual(notification)
  })

  it('rejects an empty digest and a payload of another kind', () => {
    const empty = { kind: 'free_shifts', payload: { shiftIds: [] } }
    const mixed = { kind: 'no_show', payload: { swapId: id, shiftId: id } }
    expect(jobNotificationSchema.safeParse(empty).success).toBe(false)
    expect(jobNotificationSchema.safeParse(mixed).success).toBe(false)
  })
})
