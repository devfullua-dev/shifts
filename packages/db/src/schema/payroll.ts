import {
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { bothOrNeither, isMonth } from '../sql/expressions.js'
import { punches } from './attendance.js'
import { id, instant } from './columns.js'
import { payCategoryEnum } from './enums.js'
import { employees, points, users } from './people.js'

const month = () => text().notNull()

/** A row appears when a month of a point is closed; a month without a row is open. */
export const payPeriods = pgTable(
  'pay_periods',
  {
    id: id(),
    pointId: uuid()
      .notNull()
      .references(() => points.id),
    month: month(),
    closedAt: instant(),
    closedBy: uuid().references(() => users.id),
  },
  (t) => [
    unique('pay_periods_point_month').on(t.pointId, t.month),
    check('pay_periods_month', isMonth(t.month)),
    check('pay_periods_closer', bothOrNeither(t.closedAt, t.closedBy)),
  ],
)

/** Frozen snapshot, written while closing and never recalculated. */
export const payslips = pgTable(
  'payslips',
  {
    id: id(),
    periodId: uuid()
      .notNull()
      .references(() => payPeriods.id),
    employeeId: uuid()
      .notNull()
      .references(() => employees.id),
    snapshotVersion: integer().notNull(),
  },
  (t) => [unique('payslips_period_employee').on(t.periodId, t.employeeId)],
)

/** Difference caused by a correction of a closed month, paid in an open one. */
export const payCorrections = pgTable(
  'pay_corrections',
  {
    id: id(),
    periodId: uuid()
      .notNull()
      .references(() => payPeriods.id),
    employeeId: uuid()
      .notNull()
      .references(() => employees.id),
    sourceMonth: month(),
    punchId: uuid()
      .notNull()
      .references(() => punches.id),
    amount: integer().notNull(),
    createdAt: instant().notNull(),
  },
  (t) => [
    unique('pay_corrections_once').on(t.punchId, t.employeeId, t.sourceMonth),
    check('pay_corrections_month', isMonth(t.sourceMonth)),
  ],
)

export const payslipLines = pgTable(
  'payslip_lines',
  {
    payslipId: uuid()
      .notNull()
      .references(() => payslips.id),
    position: integer().notNull(),
    category: payCategoryEnum().notNull(),
    minutes: integer().notNull(),
    /** Kopecks or groszy; a correction may be negative. */
    amount: integer().notNull(),
    correctionId: uuid().references(() => payCorrections.id),
  },
  (t) => [primaryKey({ columns: [t.payslipId, t.position] })],
)
