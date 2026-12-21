import type { Country, Position, TimeZone } from '@shifts/contracts'
import { loadRules, points, shifts, type Executor } from '@shifts/db'
import { createRulebook, type Rulebook, type Shift } from '@shifts/domain'

/** Columns of `shifts` joined with `points` that the domain needs. */
export const shiftColumns = {
  id: shifts.id,
  pointId: shifts.pointId,
  position: shifts.position,
  startsAt: shifts.startsAt,
  endsAt: shifts.endsAt,
  country: points.country,
  zone: points.timeZone,
}

export interface ShiftRow {
  id: string
  pointId: string
  position: Position
  startsAt: number
  endsAt: number
  country: Country
  zone: TimeZone
}

export const toShift = ({ startsAt, endsAt, ...row }: ShiftRow): Shift => ({
  id: row.id,
  pointId: row.pointId,
  position: row.position,
  country: row.country,
  zone: row.zone,
  start: startsAt,
  end: endsAt,
})

export const loadRulebook = async (db: Executor): Promise<Rulebook> =>
  createRulebook(await loadRules(db))
