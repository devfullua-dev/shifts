import { minute } from '../time.js'
import { violation, type Check } from './model.js'

export const shiftLength: Check = ({ shifts, rules }) =>
  shifts
    .filter(({ shift, startDate }) => {
      const length = (shift.end - shift.start) / minute
      return (
        length < rules.value('min_shift_minutes', shift.country, startDate) ||
        length > rules.value('max_shift_minutes', shift.country, startDate)
      )
    })
    .map((facts) => violation('shift_length', facts))

export const qualification: Check = ({ employee, shifts }) =>
  shifts.flatMap((facts) => [
    ...(employee.positions.includes(facts.shift.position)
      ? []
      : [violation('not_qualified', facts)]),
    ...(employee.pointIds.includes(facts.shift.pointId)
      ? []
      : [violation('not_at_point', facts)]),
  ])
