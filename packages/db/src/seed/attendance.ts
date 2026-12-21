import { minute } from '@shifts/domain'
import { seedId, seedNumber } from './ids.js'
import type { PlannedShift } from './schedule.js'

const manager: Record<string, string> = { UA: 'Ірина Мельник', PL: 'Agnieszka Kowalska' }

/**
 * Every shift of a published week gets a final outcome, so that no worker finds anything overdue
 * in the history. A few are exceptions worth showing: no-shows, automatic punch-outs, late
 * arrivals and one manager correction.
 */
export function planAttendance(shifts: readonly PlannedShift[]) {
  const worked = shifts.filter((shift) => shift.publishedAt !== undefined && shift.employeeId)
  const noShows: { shiftId: string; employeeId: string; detectedAt: number }[] = []
  const punches = worked.flatMap((shift, index) => {
    const employeeId = shift.employeeId!
    if (index % 150 === 40) {
      noShows.push({ shiftId: shift.id, employeeId, detectedAt: shift.start + 30 * minute })
      return []
    }
    const late = index % 23 === 7
    const arrival = late ? 6 + seedNumber(`late:${shift.id}`, 15) : seedNumber(`in:${shift.id}`, 14) - 10
    const punch = (kind: 'in' | 'out', at: number, source: 'kiosk' | 'auto') => ({
      id: seedId(`punch:${shift.id}:${kind}`),
      shiftId: shift.id,
      employeeId,
      kind,
      at,
      source,
      earlyApproved: false,
      reason: null,
      correctsId: null,
      createdBy: null,
      createdAt: at,
      requestId: 'seed',
    })
    const automatic = index % 57 === 11
    const departure = automatic ? 0 : seedNumber(`out:${shift.id}`, 9)
    const out = punch('out', shift.end + departure * minute, automatic ? 'auto' : 'kiosk')
    return [punch('in', shift.start + arrival * minute, 'kiosk'), out]
  })
  const wrong = punches.find((punch) => punch.kind === 'out' && punch.source === 'kiosk')!
  const shift = worked.find((item) => item.id === wrong.shiftId)!
  const correction = {
    ...wrong,
    id: seedId(`correction:${wrong.id}`),
    at: shift.end,
    source: 'manager' as const,
    reason: 'Відмітку зроблено після завершення роботи',
    correctsId: wrong.id,
    createdBy: seedId(`staff:${manager[shift.country]!}`),
    createdAt: shift.end + 24 * 60 * minute,
  }
  return { punches, corrections: [correction], noShows }
}
