import type { Rulebook } from '../rules.js'
import { dailyOvertime } from './daily-overtime.js'
import { minute, weekStart, type Interval } from '../time.js'
import type { Piece } from './pieces.js'

/**
 * Finds the overtime stretches among chronologically ordered pieces. A minute flagged by several
 * sources is still one overtime minute.
 */
export type OvertimeSource = (pieces: readonly Piece[], rules: Rulebook) => Interval[]

/** Minutes after the weekly threshold, counted in time order across all points. */
export const weeklyOvertime: OvertimeSource = (pieces, rules) => {
  const worked = new Map<string, number>()
  return pieces.flatMap((piece) => {
    const week = weekStart(piece.date)
    const before = worked.get(week) ?? 0
    worked.set(week, before + (piece.end - piece.start))
    const threshold = rules.value('overtime_week_minutes', piece.country, week) * minute
    const start = piece.start + Math.max(0, threshold - before)
    return start < piece.end ? [{ start, end: piece.end }] : []
  })
}

export const overtimeSources: readonly OvertimeSource[] = [weeklyOvertime, dailyOvertime]

/** Splits pieces so that each one is either overtime as a whole or not at all. */
export function markOvertime(
  pieces: readonly Piece[],
  rules: Rulebook,
): (Piece & { overtime: boolean })[] {
  const flagged = overtimeSources.flatMap((source) => source(pieces, rules))
  return pieces.flatMap((piece) => {
    const edges = flagged
      .flatMap((range) => [range.start, range.end])
      .filter((edge) => edge > piece.start && edge < piece.end)
    const cuts = [...new Set([piece.start, ...edges, piece.end])].sort((a, b) => a - b)
    return cuts.slice(1).map((end, index) => {
      const start = cuts[index]!
      const overtime = flagged.some((range) => start >= range.start && start < range.end)
      return { ...piece, start, end, overtime }
    })
  })
}
