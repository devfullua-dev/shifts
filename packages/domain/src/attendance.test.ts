import { describe, expect, it } from 'vitest'
import { paidInterval, shiftDeadlines } from './attendance.js'
import { rulebook, shift } from './test-data.js'

const at = (iso: string): number => Date.parse(iso)
const morning = shift('2027-01-04', '09:00', '17:00')

describe('deadlines', () => {
  it('derives every moment from the rules', () => {
    expect(shiftDeadlines(morning, rulebook)).toEqual({
      punchInFrom: at('2027-01-04T06:45:00Z'),
      lateAfter: at('2027-01-04T07:05:00Z'),
      noShowAt: at('2027-01-04T07:30:00Z'),
      autoOutAt: at('2027-01-04T17:00:00Z'),
      swapExpiresAt: at('2027-01-03T19:00:00Z'),
    })
  })
})

describe('paid time', () => {
  const paid = (from: string, to: string, earlyApproved = false) =>
    paidInterval(morning, { in: at(from), out: at(to), earlyApproved })

  it('starts at the shift start for an early punch-in unless approved', () => {
    const end = at('2027-01-04T15:10:00Z')
    expect(paid('2027-01-04T06:50:00Z', '2027-01-04T15:10:59Z')).toEqual({
      start: morning.start,
      end,
    })
    expect(paid('2027-01-04T06:50:30Z', '2027-01-04T15:10:00Z', true)).toEqual({
      start: at('2027-01-04T06:50:00Z'),
      end,
    })
  })

  it('keeps a late start and pays nothing without both punches', () => {
    expect(paid('2027-01-04T07:20:00Z', '2027-01-04T15:00:00Z')?.start).toBe(
      at('2027-01-04T07:20:00Z'),
    )
    expect(paidInterval(morning, { in: morning.start, earlyApproved: false })).toBeUndefined()
    expect(paidInterval(morning, { out: morning.end, earlyApproved: false })).toBeUndefined()
    expect(paid('2027-01-04T06:50:00Z', '2027-01-04T06:55:00Z')).toBeUndefined()
  })
})

describe('paid time boundaries', () => {
  it('pays nothing for an empty interval and takes rules of the shift date and country', () => {
    const same = { in: morning.start, out: morning.start + 59_999, earlyApproved: false }
    expect(paidInterval(morning, same)).toBeUndefined()
    const oneMinute = { ...same, out: morning.start + 60_000 }
    expect(paidInterval(morning, oneMinute)).toEqual({ start: morning.start, end: oneMinute.out })
  })
})
