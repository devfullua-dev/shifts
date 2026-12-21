import type { LocalDate } from '@shifts/contracts'
import { addDays, minute, overlap, weekStart, weekday, windowOnDay, type Interval } from '../time.js'
import { violation, type Check, type ShiftFacts } from './model.js'

/** Real minutes per group of days, with the shifts that contribute to each group. */
function totals(shifts: readonly ShiftFacts[], group: (date: LocalDate) => LocalDate) {
  const result = new Map<LocalDate, { minutes: number; shifts: Set<ShiftFacts> }>()
  for (const facts of shifts) {
    for (const segment of facts.days) {
      const key = group(segment.date)
      const total = result.get(key) ?? { minutes: 0, shifts: new Set<ShiftFacts>() }
      total.minutes += (segment.end - segment.start) / minute
      total.shifts.add(facts)
      result.set(key, total)
    }
  }
  return result
}

/** A shift crossing Monday midnight counts its minutes in both weeks. */
export const weekLimits: Check = ({ employee, shifts, rules }) =>
  [...totals(shifts, weekStart)].flatMap(([week, total]) =>
    [...total.shifts].flatMap((facts) => {
      const { country } = facts.shift
      const found = []
      if (total.minutes > rules.value('max_week_minutes', country, week)) {
        found.push(violation('week_limit', facts))
      }
      const overtime = total.minutes > rules.value('overtime_week_minutes', country, week)
      if (overtime && !employee.overtimeWeeks.includes(week)) {
        found.push(violation('overtime_unconfirmed', facts))
      }
      return found
    }),
  )

function isMinorOn(birthDate: LocalDate, date: LocalDate, adultAge: number): boolean {
  const year = Number(birthDate.slice(0, 4)) + adultAge
  return date < `${year}${birthDate.slice(4)}`
}

export const minorLimits: Check = ({ employee, shifts, rules }) => {
  const minorShifts = shifts.filter(({ shift, startDate }) =>
    isMinorOn(employee.birthDate, startDate, rules.value('adult_age', shift.country, startDate)),
  )
  const atNight = minorShifts.filter(({ shift, days }) =>
    days.some((segment) =>
      windowOnDay(
        segment.date,
        shift.zone,
        rules.value('minor_night_start', shift.country, segment.date),
        rules.value('minor_night_end', shift.country, segment.date),
      ).some((night) => overlap(night, segment) > 0),
    ),
  )
  const daily = totals(shifts, (date) => date)
  const tooLong = minorShifts.filter(({ shift, days }) =>
    days.some(
      (segment) =>
        (daily.get(segment.date)?.minutes ?? 0) >
        rules.value('minor_max_day_minutes', shift.country, segment.date),
    ),
  )
  return [
    ...atNight.map((facts) => violation('minor_night', facts)),
    ...tooLong.map((facts) => violation('minor_day_limit', facts)),
  ]
}

export const availability: Check = ({ employee, shifts }) =>
  shifts.flatMap((facts) => {
    const { zone } = facts.shift
    const onLeave = facts.days.some(({ date }) =>
      employee.leaves.some((leave) => date >= leave.from && date <= leave.to),
    )
    const busy = facts.days.some((segment) =>
      [addDays(segment.date, -1), segment.date].some((date) =>
        employee.unavailability
          .filter((item) => item.weekday === weekday(date))
          .flatMap(({ fromMinute, toMinute }): Interval[] => {
            if (fromMinute < toMinute) return windowOnDay(date, zone, fromMinute, toMinute)
            const tail = toMinute > 0 ? windowOnDay(addDays(date, 1), zone, 0, toMinute) : []
            return [...windowOnDay(date, zone, fromMinute, 24 * 60), ...tail]
          })
          .some((window) => overlap(window, segment) > 0),
      ),
    )
    return [
      ...(onLeave ? [violation('unavailable_leave', facts)] : []),
      ...(busy ? [violation('unavailable_weekly', facts)] : []),
    ]
  })
