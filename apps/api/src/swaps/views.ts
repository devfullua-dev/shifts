import type { SwapView } from '@shifts/contracts'
import { shifts, swaps, users, type Executor } from '@shifts/db'
import { desc, inArray, type SQL } from 'drizzle-orm'
import { isoOf, viewShifts } from '../shared/views.js'

export async function viewSwaps(db: Executor, where: SQL | undefined): Promise<SwapView[]> {
  const rows = await db.select().from(swaps).where(where).orderBy(desc(swaps.createdAt), swaps.id)
  if (rows.length === 0) return []
  const shiftIds = rows.flatMap((row) => [row.shiftId, row.returnShiftId].filter((id) => id !== null))
  const views = new Map(
    (await viewShifts(db, inArray(shifts.id, shiftIds))).map((view) => [view.id, view]),
  )
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      inArray(
        users.id,
        rows.flatMap((row) => [row.fromEmployeeId, row.toEmployeeId].filter((id) => id !== null)),
      ),
    )
  const person = (id: string) => people.find((item) => item.id === id)!
  return rows.map((row) => {
    const colleague = row.toEmployeeId === null ? null : person(row.toEmployeeId)
    return {
      id: row.id,
      status: row.status,
      shift: views.get(row.shiftId)!,
      from: person(row.fromEmployeeId),
      to: colleague,
      acceptedBy: row.status === 'accepted' || row.status === 'approved' ? colleague : null,
      returnShift: row.returnShiftId === null ? null : views.get(row.returnShiftId)!,
      expiresAt: isoOf(row.expiresAt),
    }
  })
}
