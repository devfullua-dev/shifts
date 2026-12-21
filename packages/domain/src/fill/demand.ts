import type { Country, LocalDate, Position, TimeZone } from '@shifts/contracts'
import type { Shift } from '../constraints/model.js'
import { addDays, recurringInterval, weekday } from '../time.js'

export interface DemandTemplate {
  pointId: string
  weekday: number
  fromMinute: number
  toMinute: number
  position: Position
  count: number
}

export interface DemandPoint {
  id: string
  country: Country
  zone: TimeZone
}

/** Places of the week that no existing shift covers, one shift per missing person. */
export function openPlaces(
  point: DemandPoint,
  weekStart: LocalDate,
  templates: readonly DemandTemplate[],
  existing: readonly Shift[],
): Shift[] {
  return [0, 1, 2, 3, 4, 5, 6].flatMap((offset) => {
    const date = addDays(weekStart, offset)
    return templates
      .filter((item) => item.pointId === point.id && item.weekday === weekday(date))
      .flatMap((item) => {
        const interval = recurringInterval(date, item.fromMinute, item.toMinute, point.zone)
        const covered = existing.filter(
          (shift) =>
            shift.pointId === point.id &&
            shift.position === item.position &&
            shift.start === interval.start &&
            shift.end === interval.end,
        ).length
        return Array.from({ length: Math.max(0, item.count - covered) }, (_, index) => ({
          id: `${point.id} ${date} ${item.fromMinute}-${item.toMinute} ${item.position} ${index}`,
          pointId: point.id,
          country: point.country,
          zone: point.zone,
          position: item.position,
          ...interval,
        }))
      })
  })
}
