import type { Country, LocalDate, Position, TimeZone } from '@shifts/contracts'
import type { Rulebook } from '../rules.js'
import { splitByDay, windowOnDay, type Interval } from '../time.js'

/** A paid interval of one shift, after early arrival and any deductions. */
export interface WorkedInterval extends Interval {
  shiftId: string
  pointId: string
  country: Country
  zone: TimeZone
  position: Position
}

/** A stretch with one local date and one night flag. */
export interface Piece extends WorkedInterval {
  date: LocalDate
  night: boolean
}

export function toPieces(worked: WorkedInterval, rules: Rulebook): Piece[] {
  return splitByDay(worked, worked.zone).flatMap((segment) => {
    const nights = windowOnDay(
      segment.date,
      worked.zone,
      rules.value('night_start', worked.country, segment.date),
      rules.value('night_end', worked.country, segment.date),
    )
    const edges = nights
      .flatMap((night) => [night.start, night.end])
      .filter((edge) => edge > segment.start && edge < segment.end)
    const cuts = [segment.start, ...edges, segment.end].sort((a, b) => a - b)
    return cuts.slice(1).map((end, index) => {
      const start = cuts[index]!
      const night = nights.some((part) => start >= part.start && start < part.end)
      return { ...worked, start, end, date: segment.date, night }
    })
  })
}
