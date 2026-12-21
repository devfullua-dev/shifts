import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { isNotFromManager, managerEntryIsExplained, onlyManagerApprovesEarly } from '../sql/expressions.js'
import { id, instant } from './columns.js'
import { punchKindEnum, punchSourceEnum } from './enums.js'
import { employees, users } from './people.js'
import { shifts } from './schedule.js'

const shiftId = () =>
  uuid()
    .notNull()
    .references(() => shifts.id)

const employeeId = () =>
  uuid()
    .notNull()
    .references(() => employees.id)

/**
 * Append-only journal (triggers in a custom migration). A correction is a new manager row;
 * the row with the highest `seq` of a shift, employee and kind is the one in force.
 */
export const punches = pgTable(
  'punches',
  {
    id: id(),
    seq: bigint({ mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
    shiftId: shiftId(),
    employeeId: employeeId(),
    kind: punchKindEnum().notNull(),
    /** The moment the employee arrived or left, by the server clock. */
    at: instant().notNull(),
    source: punchSourceEnum().notNull(),
    /** A manager lets an early arrival count from the punch and not from the shift start. */
    earlyApproved: boolean().notNull(),
    reason: text(),
    correctsId: uuid().references((): AnyPgColumn => punches.id),
    createdBy: uuid().references(() => users.id),
    createdAt: instant().notNull(),
    requestId: text().notNull(),
  },
  (t) => [
    check('punches_manager_reason', managerEntryIsExplained(t.source, t.reason, t.createdBy)),
    check('punches_early', onlyManagerApprovesEarly(t.earlyApproved, t.source)),
    /** A repeated tap or a second worker cannot add a second real punch. */
    uniqueIndex('punches_once')
      .on(t.shiftId, t.employeeId, t.kind)
      .where(isNotFromManager(t.source)),
    index('punches_shift').on(t.shiftId, t.employeeId),
  ],
)

export const noShows = pgTable(
  'no_shows',
  {
    shiftId: shiftId(),
    employeeId: employeeId(),
    detectedAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.shiftId, t.employeeId] })],
)
