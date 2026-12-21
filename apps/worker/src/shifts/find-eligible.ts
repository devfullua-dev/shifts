import { loadCandidates, type Executor } from '@shifts/db'
import { checkSchedule, localDate, newViolations, type Rulebook, type Shift } from '@shifts/domain'

/** Employees who may take the free shift without breaking a rule they did not break before. */
export async function findEligible(db: Executor, shift: Shift, rules: Rulebook): Promise<string[]> {
  const candidates = await loadCandidates(db, {
    pointId: shift.pointId,
    around: shift,
    date: localDate(shift.start, shift.zone),
  })
  return candidates
    .filter(({ employee, shifts }) => {
      const before = checkSchedule(employee, shifts, rules)
      const after = checkSchedule(employee, [...shifts, shift], rules)
      return newViolations(before, after).length === 0
    })
    .map(({ employee }) => employee.id)
}
