import type { TimesheetRow } from '@shifts/contracts'
import { assignments, noShows, shifts, users, weeks, type Executor } from '@shifts/db'
import { deductBreak, paidInterval, shiftDeadlines } from '@shifts/domain'
import { and, eq, inArray, isNull, type SQL } from 'drizzle-orm'
import { loadRulebook, loadShifts } from '../shared/load.js'
import { isoOf, viewShifts } from '../shared/views.js'
import { punchesInForce, type Punch } from './punches.js'

const punchView = (punch: Punch | undefined) =>
  punch
    ? {
        at: isoOf(punch.at),
        source: punch.source === 'manager' ? ('correction' as const) : punch.source,
      }
    : null

/** One row per published shift that somebody holds or failed to come to. */
export async function timesheetRows(db: Executor, where: SQL | undefined): Promise<TimesheetRow[]> {
  const published = db.select({ id: weeks.id }).from(weeks).where(eq(weeks.status, 'published'))
  const scope = and(where, inArray(shifts.weekId, published), isNull(shifts.cancelledAt))
  const views = await viewShifts(db, scope)
  if (views.length === 0) return []
  const ids = views.map((view) => view.id)
  const starts = new Map((await loadShifts(db, inArray(shifts.id, ids))).map((s) => [s.id, s]))
  const held = await db.select().from(assignments).where(inArray(assignments.shiftId, ids))
  const missed = await db
    .select({ shiftId: noShows.shiftId, id: users.id, name: users.name })
    .from(noShows)
    .innerJoin(users, eq(users.id, noShows.employeeId))
    .where(inArray(noShows.shiftId, ids))
  const journal = await punchesInForce(db, ids)
  const authors = await db.select({ id: users.id, name: users.name }).from(users)
  const rulebook = await loadRulebook(db)
  return views.flatMap((shift) => {
    const assignment = held.find((item) => item.shiftId === shift.id)
    const absent = missed.find((item) => item.shiftId === shift.id)
    if (!assignment && !absent) return []
    const worker = assignment?.employeeId ?? absent!.id
    const arrived = journal.of(shift.id, worker, 'in')
    const left = journal.of(shift.id, worker, 'out')
    const marked = journal.of(shift.id, worker, 'break')
    const span = starts.get(shift.id)!
    const paid = paidInterval(span, {
      ...(arrived && { in: arrived.at }),
      ...(left && { out: left.at }),
      earlyApproved: arrived?.earlyApproved ?? false,
    })
    // Who takes an urgent shift after its start is late counting from then.
    const due = Math.max(span.start, assignment?.assignedAt ?? span.start)
    const { lateAfter } = shiftDeadlines(span, rulebook)
    return [
      {
        shift,
        in: punchView(arrived),
        out: punchView(left),
        late: arrived !== undefined && arrived.at > due + (lateAfter - span.start),
        noShow: absent !== undefined,
        absent: absent ? { id: absent.id, name: absent.name } : null,
        needsReview: left?.source === 'auto',
        earlyApproved: arrived?.earlyApproved ?? false,
        breakAt: marked ? isoOf(marked.at) : null,
        autoBreak: paid !== undefined && paid !== null && deductBreak(span, paid, rulebook, marked?.at).automatic,
        corrections: journal.all
          .filter((item) => item.shiftId === shift.id && item.source === 'manager')
          .map((item) => ({
            at: isoOf(item.createdAt),
            by: authors.find((author) => author.id === item.createdBy)!,
            reason: item.reason!,
          })),
      },
    ]
  })
}
