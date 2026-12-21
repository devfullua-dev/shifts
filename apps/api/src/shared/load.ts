import {
  loadCandidates,
  points,
  rules,
  shifts,
  type Cache,
  type Executor,
} from '@shifts/db'
import {
  checkSchedule,
  createRulebook,
  newViolations,
  type Candidate,
  type Rulebook,
  type Shift,
  type Violation,
} from '@shifts/domain'
import { ruleSchema, type LocalDate } from '@shifts/contracts'
import { and, eq, isNull, type SQL } from 'drizzle-orm'

export const rulesKey = 'rules'
/** A rule changes by a data migration, so a minute of delay after a release is within what is allowed. */
export const rulesTtlSeconds = 60
let rulesCache: Cache | undefined

/** Where the rules are kept between requests; without one every request reads them from the database. */
export const cacheRulesIn = (cache: Cache | undefined): void => {
  rulesCache = cache
}

export const loadRulebook = async (db: Executor): Promise<Rulebook> => {
  const read = async () =>
    (await db.select().from(rules)).map(({ kind, country, validFrom, value }) => ({
      kind,
      country,
      validFrom,
      value,
    }))
  const rows = rulesCache
    ? await rulesCache.remember(rulesKey, ruleSchema.array(), rulesTtlSeconds, read)
    : await read()
  return createRulebook(rows)
}

const shiftColumns = {
  id: shifts.id,
  pointId: shifts.pointId,
  position: shifts.position,
  start: shifts.startsAt,
  end: shifts.endsAt,
  country: points.country,
  zone: points.timeZone,
}

/** Shifts that are still on the schedule, as the domain sees them. */
export const loadShifts = (db: Executor, where: SQL | undefined): Promise<Shift[]> =>
  db
    .select(shiftColumns)
    .from(shifts)
    .innerJoin(points, eq(points.id, shifts.pointId))
    .where(and(where, isNull(shifts.cancelledAt)))

export type Person = Candidate & { name: string }

export interface LoadScope {
  /** Instants the change touches; neighbouring shifts are loaded around them. */
  from: number
  to: number
  /** The latest local date of the shifts in question: positions are those in force then. */
  date: LocalDate
}

/** Everything `checkSchedule` needs about the employees, keyed by id. */
export async function loadPeople(
  db: Executor,
  ids: readonly string[],
  { from, to, date }: LoadScope,
): Promise<Map<string, Person>> {
  const around = { start: from, end: to }
  const found = await loadCandidates(db, { around, date, employeeIds: ids })
  return new Map(found.map((person) => [person.employee.id, person]))
}
/** What a change of one person's shifts would break that is not broken now. */
export function brokenBy(
  person: Person,
  change: { remove?: readonly string[]; add?: readonly Shift[] },
  rulebook: Rulebook,
): Violation[] {
  const { employee, shifts: current } = person
  const add = change.add ?? []
  const gone = new Set([...(change.remove ?? []), ...add.map((shift) => shift.id)])
  const next = [...current.filter((shift) => !gone.has(shift.id)), ...add]
  return newViolations(
    checkSchedule(employee, current, rulebook),
    checkSchedule(employee, next, rulebook),
  )
}
