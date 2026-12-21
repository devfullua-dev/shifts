import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { isAfter, isMonday, isNotBefore, isOpenSwap } from '../sql/expressions.js'
import { id, instant } from './columns.js'
import { positionEnum, swapStatusEnum, timeOffStatusEnum, weekStatusEnum } from './enums.js'
import { employees, points, users } from './people.js'

const pointId = () =>
  uuid()
    .notNull()
    .references(() => points.id)

const employeeId = () =>
  uuid()
    .notNull()
    .references(() => employees.id)

export const weeks = pgTable(
  'weeks',
  {
    id: id(),
    pointId: pointId(),
    /** Monday in the point's calendar. */
    weekStart: date({ mode: 'string' }).notNull(),
    status: weekStatusEnum().notNull(),
    publishedAt: instant(),
  },
  (t) => [
    unique('weeks_point_start').on(t.pointId, t.weekStart),
    check('weeks_monday', isMonday(t.weekStart)),
  ],
)

export const shifts = pgTable(
  'shifts',
  {
    id: id(),
    weekId: uuid()
      .notNull()
      .references(() => weeks.id),
    pointId: pointId(),
    position: positionEnum().notNull(),
    startsAt: instant().notNull(),
    endsAt: instant().notNull(),
    /** Set when nobody punched in and the shift was released. */
    urgent: boolean().notNull(),
    /** A shift removed from the schedule stays for the change log. */
    cancelledAt: instant(),
  },
  (t) => [
    check('shifts_interval', isAfter(t.endsAt, t.startsAt)),
    /** Target of the foreign key that keeps the copy of the interval in `assignments` true. */
    unique('shifts_interval_key').on(t.id, t.startsAt, t.endsAt),
    index('shifts_point_start').on(t.pointId, t.startsAt),
    index('shifts_week').on(t.weekId),
  ],
)

/**
 * The primary key allows one employee per shift; an exclusion constraint (custom migration)
 * forbids overlapping shifts of one employee. A free shift has no row.
 */
export const assignments = pgTable(
  'assignments',
  {
    shiftId: uuid().primaryKey(),
    employeeId: employeeId(),
    startsAt: instant().notNull(),
    endsAt: instant().notNull(),
    assignedAt: instant().notNull(),
  },
  (t) => [
    foreignKey({
      name: 'assignments_shift',
      columns: [t.shiftId, t.startsAt, t.endsAt],
      foreignColumns: [shifts.id, shifts.startsAt, shifts.endsAt],
    }).onUpdate('cascade'),
    index('assignments_employee').on(t.employeeId, t.startsAt),
  ],
)

export const demandTemplates = pgTable('demand_templates', {
  id: id(),
  pointId: pointId(),
  weekday: integer().notNull(),
  fromMinute: integer().notNull(),
  toMinute: integer().notNull(),
  position: positionEnum().notNull(),
  count: integer().notNull(),
})

export const overtimeApprovals = pgTable(
  'overtime_approvals',
  {
    employeeId: employeeId(),
    weekStart: date({ mode: 'string' }).notNull(),
    approvedBy: uuid()
      .notNull()
      .references(() => users.id),
    approvedAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.weekStart] })],
)

export const timeOff = pgTable(
  'time_off',
  {
    id: id(),
    employeeId: employeeId(),
    fromDate: date({ mode: 'string' }).notNull(),
    toDate: date({ mode: 'string' }).notNull(),
    status: timeOffStatusEnum().notNull(),
    requestedAt: instant().notNull(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: instant(),
  },
  (t) => [check('time_off_dates', isNotBefore(t.toDate, t.fromDate))],
)

export const swaps = pgTable(
  'swaps',
  {
    id: id(),
    shiftId: uuid()
      .notNull()
      .references(() => shifts.id),
    fromEmployeeId: employeeId(),
    /** Null offers the shift to everyone who may take it, until somebody accepts. */
    toEmployeeId: uuid().references(() => employees.id),
    /** A shift of the colleague given in return; null hands the shift over. */
    returnShiftId: uuid().references(() => shifts.id),
    status: swapStatusEnum().notNull(),
    /** Error catalog code of a refusal. */
    reason: text(),
    createdAt: instant().notNull(),
    expiresAt: instant().notNull(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: instant(),
  },
  (t) => [
    uniqueIndex('swaps_one_open_per_shift')
      .on(t.shiftId)
      .where(isOpenSwap(t.status)),
  ],
)

export const scheduleChanges = pgTable('schedule_changes', {
  id: id(),
  weekId: uuid()
    .notNull()
    .references(() => weeks.id),
  shiftId: uuid()
    .notNull()
    .references(() => shifts.id),
  actorId: uuid()
    .notNull()
    .references(() => users.id),
  action: text().notNull(),
  details: jsonb().notNull(),
  createdAt: instant().notNull(),
  requestId: text().notNull(),
})
