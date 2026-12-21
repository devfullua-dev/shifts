import { assignments, shifts, swaps, weeks, type Transaction } from '@shifts/db'
import { lockScheduleRows } from '@shifts/db'
import { localDate, shiftDeadlines, type Rulebook, type Shift } from '@shifts/domain'
import { and, eq, isNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { ProblemError } from '../http/problem.js'
import { record } from '../manager/shifts.js'
import type { PointRow } from '../manager/week-data.js'
import type { SessionUser } from '../auth/session.js'
import { brokenBy, loadPeople, loadRulebook, loadShifts } from '../shared/load.js'
import { notify } from '../shared/notify.js'
import { violationViews } from '../shared/views.js'

export type Swap = typeof swaps.$inferSelect

/** A published shift the employee holds now; anything else cannot be traded. */
async function heldShift(tx: Transaction, shiftId: string, employeeId: string): Promise<Shift> {
  const [row] = await tx
    .select({ id: shifts.id })
    .from(assignments)
    .innerJoin(shifts, eq(shifts.id, assignments.shiftId))
    .innerJoin(weeks, eq(weeks.id, shifts.weekId))
    .where(
      and(
        eq(assignments.shiftId, shiftId),
        eq(assignments.employeeId, employeeId),
        eq(weeks.status, 'published'),
        isNull(shifts.cancelledAt),
      ),
    )
  if (!row) throw new ProblemError('swap_state')
  const [shift] = await loadShifts(tx, eq(shifts.id, shiftId))
  return shift!
}

const expiryOf = (shift: Shift, rulebook: Rulebook): number =>
  shiftDeadlines(shift, rulebook).swapExpiresAt

export async function offerSwap(
  tx: Transaction,
  employeeId: string,
  { shiftId, toEmployeeId }: { shiftId: string; toEmployeeId: string | null },
  now: number,
): Promise<string> {
  if (toEmployeeId === employeeId) throw new ProblemError('swap_state')
  await lockScheduleRows(tx, { employeeIds: [employeeId], shiftIds: [shiftId] })
  const shift = await heldShift(tx, shiftId, employeeId)
  const expiresAt = expiryOf(shift, await loadRulebook(tx))
  if (now >= expiresAt) throw new ProblemError('swap_expired')
  if (toEmployeeId !== null) {
    const scope = { from: shift.start, to: shift.end, date: localDate(shift.start, shift.zone) }
    if (!(await loadPeople(tx, [toEmployeeId], scope)).has(toEmployeeId)) {
      throw new ProblemError('not_found')
    }
  }
  const id = randomUUID()
  const inserted = await tx
    .insert(swaps)
    .values({
      id,
      shiftId,
      fromEmployeeId: employeeId,
      toEmployeeId,
      status: 'offered',
      createdAt: now,
      expiresAt,
    })
    // One open offer per shift is a unique index.
    .onConflictDoNothing()
    .returning({ id: swaps.id })
  if (inserted.length === 0) throw new ProblemError('swap_state')
  if (toEmployeeId !== null) {
    await notify(tx, now, [
      {
        userId: toEmployeeId,
        kind: 'swap_offered',
        payload: { swapId: id, shiftId },
        dedupeKey: `swap_offered:${id}`,
      },
    ])
  }
  return id
}

/** The swap, locked together with its people and shifts in the common order. */
async function lockSwap(
  tx: Transaction,
  swapId: string,
  acceptor?: string,
  offered?: string | null,
): Promise<Swap> {
  const [seen] = await tx.select().from(swaps).where(eq(swaps.id, swapId))
  if (!seen) throw new ProblemError('not_found')
  await lockScheduleRows(tx, {
    employeeIds: [seen.fromEmployeeId, seen.toEmployeeId, acceptor].filter((id) => !!id) as string[],
    shiftIds: [seen.shiftId, seen.returnShiftId, offered].filter((id) => !!id) as string[],
  })
  const [swap] = await tx.select().from(swaps).where(eq(swaps.id, swapId)).for('update')
  if (swap!.toEmployeeId !== seen.toEmployeeId) throw new ProblemError('swap_state')
  return swap!
}

/** Both sides are checked as they would be after the trade, on the rows as they are now. */
async function tradeOf(tx: Transaction, swap: Swap, acceptor: string) {
  const given = await heldShift(tx, swap.shiftId, swap.fromEmployeeId)
  const taken =
    swap.returnShiftId === null ? undefined : await heldShift(tx, swap.returnShiftId, acceptor)
  const all = [given, ...(taken ? [taken] : [])]
  const scope = {
    from: Math.min(...all.map((shift) => shift.start)),
    to: Math.max(...all.map((shift) => shift.end)),
    date: localDate(given.start, given.zone),
  }
  const people = await loadPeople(tx, [swap.fromEmployeeId, acceptor], scope)
  const rulebook = await loadRulebook(tx)
  const sides = [
    { id: swap.fromEmployeeId, remove: given, add: taken },
    { id: acceptor, remove: taken, add: given },
  ]
  const violations = sides.flatMap(({ id, remove, add }) => {
    const person = people.get(id)
    if (!person) throw new ProblemError('not_found')
    const change = { remove: remove ? [remove.id] : [], add: add ? [add] : [] }
    return violationViews(brokenBy(person, change, rulebook), id, [...person.shifts, ...all])
  })
  if (violations.length > 0) throw new ProblemError('rule_violation', { violations })
  return { given, taken, rulebook }
}

export async function acceptSwap(
  tx: Transaction,
  employeeId: string,
  swapId: string,
  returnShiftId: string | null,
  now: number,
): Promise<void> {
  const swap = await lockSwap(tx, swapId, employeeId, returnShiftId)
  const forMe = swap.toEmployeeId === null || swap.toEmployeeId === employeeId
  if (!forMe || swap.fromEmployeeId === employeeId) throw new ProblemError('not_found')
  if (swap.status !== 'offered') throw new ProblemError('swap_state')
  if (now >= swap.expiresAt) throw new ProblemError('swap_expired')
  const next = { ...swap, returnShiftId }
  const { taken, rulebook } = await tradeOf(tx, next, employeeId)
  // The offer lasts until twelve hours before the earlier of the two shifts.
  const expiresAt = Math.min(swap.expiresAt, taken ? expiryOf(taken, rulebook) : swap.expiresAt)
  if (now >= expiresAt) throw new ProblemError('swap_expired')
  await tx
    .update(swaps)
    .set({ status: 'accepted', toEmployeeId: employeeId, returnShiftId, expiresAt })
    .where(eq(swaps.id, swapId))
  await notify(tx, now, [
    {
      userId: swap.fromEmployeeId,
      kind: 'swap_accepted',
      payload: { swapId, shiftId: swap.shiftId },
      dedupeKey: `swap_accepted:${swapId}`,
    },
  ])
}

export async function cancelSwap(
  tx: Transaction,
  employeeId: string,
  swapId: string,
): Promise<void> {
  const swap = await lockSwap(tx, swapId)
  if (swap.fromEmployeeId !== employeeId) throw new ProblemError('not_found')
  if (swap.status !== 'offered' && swap.status !== 'accepted') throw new ProblemError('swap_state')
  await tx.update(swaps).set({ status: 'cancelled' }).where(eq(swaps.id, swapId))
}

/** Gives each side the other's shift in one transaction: all of it or nothing. */
export async function decideSwap(
  { tx, user, point, now }: { tx: Transaction; user: SessionUser; point: PointRow; now: number },
  swapId: string,
  approve: boolean,
): Promise<void> {
  const swap = await lockSwap(tx, swapId)
  const [shift] = await tx.select().from(shifts).where(eq(shifts.id, swap.shiftId))
  if (shift!.pointId !== point.id) throw new ProblemError('not_found')
  if (swap.status !== 'accepted') throw new ProblemError('swap_state')
  const colleague = swap.toEmployeeId!
  const sides = [swap.fromEmployeeId, colleague]
  const decided = { decidedBy: user.id, decidedAt: now }
  const kind = approve ? 'swap_approved' : 'swap_declined'
  if (approve) {
    if (now >= swap.expiresAt) throw new ProblemError('swap_expired')
    const { given, taken } = await tradeOf(tx, swap, colleague)
    const moves = [
      { shift: given, to: colleague, from: swap.fromEmployeeId },
      ...(taken ? [{ shift: taken, to: swap.fromEmployeeId, from: colleague }] : []),
    ]
    // Both rows leave before either returns, so two overlapping shifts can change hands.
    for (const move of moves) {
      await tx.delete(assignments).where(eq(assignments.shiftId, move.shift.id))
    }
    for (const { shift: moved, to, from } of moves) {
      await tx.insert(assignments).values({
        shiftId: moved.id,
        employeeId: to,
        startsAt: moved.start,
        endsAt: moved.end,
        assignedAt: now,
      })
      const [row] = await tx.select().from(shifts).where(eq(shifts.id, moved.id))
      await record({ tx, user, point, now }, row!.weekId, moved.id, 'updated', [from, to])
    }
  }
  await tx
    .update(swaps)
    .set({ status: approve ? 'approved' : 'declined', ...decided })
    .where(eq(swaps.id, swapId))
  await notify(
    tx,
    now,
    sides.map((userId) => ({
      userId,
      kind,
      payload: { swapId, shiftId: swap.shiftId },
      dedupeKey: `${kind}:${swapId}:${userId}`,
    })),
  )
}
