import { localDate, type Shift } from '@shifts/domain'
import type { Executor } from '@shifts/db'
import type { Rulebook } from '@shifts/domain'
import { brokenBy, loadPeople } from './load.js'

/** Ids of the shifts the employee could take without breaking a rule that holds now. */
export async function fittingShifts(
  db: Executor,
  employeeId: string,
  candidates: readonly Shift[],
  rulebook: Rulebook,
): Promise<string[]> {
  if (candidates.length === 0) return []
  const from = Math.min(...candidates.map((shift) => shift.start))
  const to = Math.max(...candidates.map((shift) => shift.end))
  const fits: string[] = []
  for (const shift of candidates) {
    const date = localDate(shift.start, shift.zone)
    const person = (await loadPeople(db, [employeeId], { from, to, date })).get(employeeId)
    if (person && brokenBy(person, { add: [shift] }, rulebook).length === 0) fits.push(shift.id)
  }
  return fits
}
