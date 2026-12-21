import { describe, expect, it } from 'vitest'
import { rulebook, shift } from '../test-data.js'
import { minute } from '../time.js'
import { markOvertime, weeklyOvertime } from './overtime.js'
import { toPieces } from './pieces.js'

const day = (date: string, from = '08:00', to = '18:00') => {
  const item = shift(date, from, to)
  return toPieces({ ...item, shiftId: item.id }, rulebook)
}
const week = ['04', '05', '06'].flatMap((value) => day(`2027-01-${value}`))

describe('weekly overtime', () => {
  it('flags nothing up to the threshold and only the minutes after it', () => {
    expect(weeklyOvertime(week, rulebook)).toEqual([])
    const [fifth] = day('2027-01-08')
    expect(weeklyOvertime([...week, fifth!], rulebook)).toEqual([])
    const [sixth] = day('2027-01-09')
    expect(weeklyOvertime([...week, fifth!, sixth!], rulebook)).toEqual([
      { start: sixth!.start, end: sixth!.end },
    ])
  })

  it('cuts the piece that crosses the threshold', () => {
    const long = day('2027-01-08', '08:00', '20:00')
    const marked = markOvertime([...week, ...long], rulebook)
    expect(marked.slice(-2).map((piece) => [(piece.end - piece.start) / minute, piece.overtime]))
      .toEqual([[600, false], [120, true]])
  })

  it('stops at midnight of Sunday for a shift that runs into the next week', () => {
    const night = day('2027-01-10', '20:00', '04:00')
    const before = [...week, ...day('2027-01-08'), ...night]
    const marked = markOvertime(before, rulebook).filter((piece) => piece.shiftId === night[0]!.shiftId)
    expect(marked.map((piece) => [piece.date, (piece.end - piece.start) / minute, piece.overtime]))
      .toEqual([
        ['2027-01-10', 120, true],
        ['2027-01-10', 120, true],
        ['2027-01-11', 240, false],
      ])
  })

  it('starts counting again on Monday', () => {
    const next = day('2027-01-11')
    const all = [...week, ...day('2027-01-08'), ...next]
    expect(weeklyOvertime(all, rulebook)).toEqual([])
  })
})

describe('pieces', () => {
  it('cuts at midnight and at both edges of the night', () => {
    const pieces = day('2027-01-04', '21:00', '07:00')
    expect(pieces.map((piece) => [piece.date, piece.night, (piece.end - piece.start) / minute]))
      .toEqual([
        ['2027-01-04', false, 60],
        ['2027-01-04', true, 120],
        ['2027-01-05', true, 360],
        ['2027-01-05', false, 60],
      ])
  })
})
