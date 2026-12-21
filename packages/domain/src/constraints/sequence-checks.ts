import { addDays, minute } from '../time.js'
import { violation, type Check, type ShiftFacts } from './model.js'

const byStart = (a: ShiftFacts, b: ShiftFacts): number =>
  a.shift.start - b.shift.start || a.shift.id.localeCompare(b.shift.id)

/** Overlaps and short rest between any two shifts; the later shift selects the rest rule. */
export const restAndOverlap: Check = ({ shifts, rules }) => {
  const ordered = [...shifts].sort(byStart)
  return ordered.flatMap((later, index) =>
    ordered.slice(0, index).flatMap((earlier) => {
      const gap = (later.shift.start - earlier.shift.end) / minute
      const required = rules.value('min_rest_minutes', later.shift.country, later.startDate)
      if (gap >= required) return []
      const code = gap < 0 ? 'overlap' : 'rest'
      return [violation(code, earlier), violation(code, later)]
    }),
  )
}

/** A working day is the local date on which a shift starts. */
export const consecutiveDays: Check = ({ shifts, rules }) => {
  const runs: ShiftFacts[][] = []
  let previous = ''
  for (const facts of [...shifts].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    const continues = previous !== '' && facts.startDate <= addDays(previous, 1)
    if (continues) runs.at(-1)?.push(facts)
    else runs.push([facts])
    previous = facts.startDate
  }
  return runs.flatMap((run) => {
    const dates = [...new Set(run.map((facts) => facts.startDate))]
    const tooLong = dates.some((date, index) =>
      run.some(
        ({ shift, startDate }) =>
          startDate === date &&
          index >= rules.value('max_consecutive_days', shift.country, date),
      ),
    )
    return tooLong ? run.map((facts) => violation('consecutive_days', facts)) : []
  })
}
