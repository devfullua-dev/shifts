import { inArray } from 'drizzle-orm'
import type { Transaction } from './client.js'
import { employees, shifts } from './schema.js'

/**
 * The one lock order of every flow, in any process, that changes who works when or what was
 * punched: employees by id, then shifts by id. Rules are checked after the locks.
 */
export async function lockScheduleRows(
  tx: Transaction,
  rows: { employeeIds?: readonly string[]; shiftIds?: readonly string[] },
): Promise<void> {
  const people = [...new Set(rows.employeeIds ?? [])]
  if (people.length > 0) {
    await tx
      .select({ id: employees.id })
      .from(employees)
      .where(inArray(employees.id, people))
      .orderBy(employees.id)
      .for('no key update')
  }
  const held = [...new Set(rows.shiftIds ?? [])]
  if (held.length > 0) {
    await tx
      .select({ id: shifts.id })
      .from(shifts)
      .where(inArray(shifts.id, held))
      .orderBy(shifts.id)
      .for('update')
  }
}
