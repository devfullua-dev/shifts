import type { Country, LocalDate, PayCategory, PayLine, Position } from '@shifts/contracts'
import type { Rulebook } from '../rules.js'
import { minute, monthDates } from '../time.js'
import { markOvertime } from './overtime.js'
import { toPieces, type WorkedInterval } from './pieces.js'

export interface Rate {
  position: Position
  validFrom: LocalDate
  /** Kopecks or groszy per hour. */
  perHour: number
}

export interface PayInput {
  /** Every paid interval of the employee, from the Monday of the month's first week. */
  worked: readonly WorkedInterval[]
  rates: readonly Rate[]
  holidays: ReadonlySet<`${Country}:${LocalDate}`>
  rules: Rulebook
  /** `YYYY-MM` in the point's time zone. */
  month: string
}

export interface PointPay {
  pointId: string
  lines: PayLine[]
}

/** Rate × minutes × percent is exact; one division by this gives money. */
const scale = 60 * 100

const roundMoney = (numerator: number): number => {
  if (!Number.isSafeInteger(numerator * 2)) throw new RangeError('Pay amount is too large')
  return Math.sign(numerator) * Math.floor((Math.abs(numerator) * 2 + scale) / (scale * 2))
}

function rateOn(rates: readonly Rate[], position: Position, date: LocalDate): number {
  const applicable = rates
    .filter((rate) => rate.position === position && rate.validFrom <= date)
    .sort((a, b) => a.validFrom.localeCompare(b.validFrom))
    .at(-1)
  if (!applicable) throw new Error(`No rate for ${position} on ${date}`)
  return applicable.perHour
}

const order: readonly PayCategory[] = ['base', 'night', 'holiday', 'overtime']

/** Payslip lines per point. Night is a premium on top of the line that holds the minute. */
export function calculatePay({ worked, rates, holidays, rules, month }: PayInput): PointPay[] {
  const { first, last } = monthDates(month)
  const chronological = worked
    .flatMap((interval) => toPieces(interval, rules))
    .sort((a, b) => a.start - b.start || a.shiftId.localeCompare(b.shiftId))
  const totals = new Map<string, Map<PayCategory, { minutes: number; numerator: number }>>()
  for (const piece of markOvertime(chronological, rules)) {
    if (piece.date < first || piece.date > last) continue
    const { country, date, pointId } = piece
    const minutes = (piece.end - piece.start) / minute
    const rate = rateOn(rates, piece.position, date)
    const point = totals.get(pointId) ?? new Map<PayCategory, never>()
    totals.set(pointId, point)
    const add = (category: PayCategory, percent: number): void => {
      const line = point.get(category) ?? { minutes: 0, numerator: 0 }
      point.set(category, {
        minutes: line.minutes + minutes,
        numerator: line.numerator + rate * minutes * percent,
      })
    }
    let best: { category: PayCategory; percent: number } = { category: 'base', percent: 100 }
    const offer = (category: PayCategory, percent: number): void => {
      if (percent >= best.percent) best = { category, percent }
    }
    if (piece.overtime) offer('overtime', rules.value('overtime_percent', country, date))
    if (holidays.has(`${country}:${date}`)) {
      offer('holiday', rules.value('holiday_percent', country, date))
    }
    add(best.category, best.percent)
    if (piece.night) add('night', rules.value('night_premium_percent', country, date))
  }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pointId, categories]) => ({
      pointId,
      lines: [...categories]
        .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
        .map(([category, line]) => ({
          category,
          minutes: line.minutes,
          amount: roundMoney(line.numerator),
        })),
    }))
}

const total = (lines: readonly PayLine[]): number =>
  lines.reduce((sum, line) => sum + line.amount, 0)

/** What still has to be paid or taken back after a closed payslip turned out to be wrong. */
export function correctionAmount(
  frozen: readonly PayLine[],
  issued: readonly number[],
  recalculated: readonly PayLine[],
): number {
  return issued.reduce((rest, amount) => rest - amount, total(recalculated) - total(frozen))
}
