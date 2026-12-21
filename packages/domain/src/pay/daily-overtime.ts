import { minute } from '../time.js'
import type { OvertimeSource } from './overtime.js'

/**
 * Minutes after the daily threshold of a local date, across all points. A country without daily
 * overtime has a threshold that no day reaches.
 */
export const dailyOvertime: OvertimeSource = (pieces, rules) => {
  const worked = new Map<string, number>()
  return pieces.flatMap((piece) => {
    const before = worked.get(piece.date) ?? 0
    worked.set(piece.date, before + (piece.end - piece.start))
    const threshold = rules.value('overtime_day_minutes', piece.country, piece.date) * minute
    const start = piece.start + Math.max(0, threshold - before)
    return start < piece.end ? [{ start, end: piece.end }] : []
  })
}
