import type { Position } from '@shifts/contracts'
import { pointId, seedPoints } from './people.js'

type Slot = [from: number, to: number, position: Position]

const daily: Slot[] = [
  [7 * 60, 13 * 60, 'senior_barista'],
  [7 * 60, 13 * 60, 'barista'],
  [13 * 60, 19 * 60, 'barista'],
  [13 * 60, 19 * 60, 'cashier'],
]

/** Two points stay open late on Fridays and Saturdays, so some paid minutes are night ones. */
const late: Slot = [17 * 60, 23 * 60, 'barista']

export const seedTemplates = seedPoints.flatMap(({ code }) =>
  [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) =>
    [...daily, ...(code !== 'pechersk' && (weekday === 5 || weekday === 6) ? [late] : [])].map(
      ([fromMinute, toMinute, position]) => ({
        pointId: pointId(code),
        weekday,
        fromMinute,
        toMinute,
        position,
        count: 1,
      }),
    ),
  ),
)
