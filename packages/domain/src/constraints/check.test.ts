import { describe, expect, it } from 'vitest'
import { employee, rulebook, shift } from '../test-data.js'
import { checkSchedule, newViolations } from './check.js'
import type { Shift } from './model.js'

const codes = (shifts: Shift[], who = employee()): string[] => [
  ...new Set(checkSchedule(who, shifts, rulebook).map((item) => item.code)),
]

describe('single shift', () => {
  it.each([
    ['09:00', '12:59', ['shift_length']],
    ['09:00', '13:00', []],
    ['09:00', '21:00', []],
    ['09:00', '21:01', ['shift_length']],
  ])('%s–%s', (from, to, expected) => {
    expect(codes([shift('2027-01-04', from, to)])).toEqual(expected)
  })

  it('measures length in real time on the night clocks move forward', () => {
    expect(codes([shift('2027-03-27', '23:00', '04:00')])).toEqual([])
    expect(() => shift('2027-03-27', '23:00', '03:00')).toThrow('does not exist')
    expect(codes([shift('2027-03-28', '00:00', '04:00')])).toEqual(['shift_length'])
  })

  it('requires the position and the point', () => {
    const other = shift('2027-01-04', '09:00', '17:00', { position: 'cashier', pointId: 'x' })
    expect(codes([other])).toEqual(['not_at_point', 'not_qualified'])
  })
})

describe('rest, overlap and days in a row', () => {
  const evening = shift('2027-01-04', '14:00', '22:00')

  it.each([
    ['09:00', []],
    ['08:59', ['rest']],
  ])('next shift from %s', (from, expected) => {
    expect(codes([evening, shift('2027-01-05', from, '15:00')])).toEqual(expected)
  })

  it('counts rest across points and reports both shifts', () => {
    const next = shift('2027-01-05', '07:00', '15:00', { pointId: 'pechersk' })
    expect(checkSchedule(employee(), [next, evening], rulebook).map((item) => item.shiftId))
      .toEqual([evening.id, next.id])
  })

  it('reports an overlap instead of rest', () => {
    expect(codes([evening, shift('2027-01-04', '18:00', '23:00')])).toEqual(['overlap'])
  })

  const days = (count: number): Shift[] =>
    Array.from({ length: count }, (_, index) =>
      shift(`2027-01-${String(4 + index).padStart(2, '0')}`, '09:00', '13:00'),
    )

  it('allows six days in a row and rejects the seventh across the week boundary', () => {
    expect(codes(days(6))).toEqual([])
    expect(codes(days(7))).toEqual(['consecutive_days'])
    const gap = [...days(6), shift('2027-01-11', '09:00', '13:00')]
    expect(codes(gap)).toEqual([])
  })

  it('counts two shifts of one date as one day', () => {
    expect(codes([...days(6), shift('2027-01-04', '09:00', '13:00', { id: 'again' })])).toEqual([
      'overlap',
    ])
  })

  it('tells what a change newly breaks', () => {
    const before = checkSchedule(employee(), days(6), rulebook)
    const after = checkSchedule(employee(), days(7), rulebook)
    expect(newViolations(before, after)).toHaveLength(7)
    expect(newViolations(after, after)).toEqual([])
  })
})

describe('runs of working days', () => {
  const at = (day: number, id?: string): Shift =>
    shift(`2027-01-${String(day).padStart(2, '0')}`, '09:00', '13:00', id ? { id } : {})

  it('are built from dates in order, whatever the input order', () => {
    const shifts = [10, 4, 7, 5, 9, 6, 8].map((day) => at(day))
    expect(checkSchedule(employee(), shifts, rulebook)).toHaveLength(7)
  })

  it('report only the run that is too long', () => {
    const shifts = [...[4, 5, 6, 7, 8, 9, 10].map((day) => at(day)), at(12, 'later')]
    const flagged = checkSchedule(employee(), shifts, rulebook).map((item) => item.shiftId)
    expect(flagged).not.toContain('later')
    expect(flagged).toHaveLength(7)
  })

  it('ignore touching shifts that are far enough apart and order ties by id', () => {
    const first = at(4, 'b')
    const second = at(4, 'a')
    expect(checkSchedule(employee(), [first, second], rulebook).map((item) => item.shiftId))
      .toEqual(['a', 'b'])
  })
})
