import { check, date, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core'
import { between, isPositive, managerHasPoint } from '../sql/expressions.js'
import { id, instant } from './columns.js'
import {
  countryEnum,
  currencyEnum,
  localeEnum,
  positionEnum,
  roleEnum,
  timeZoneEnum,
} from './enums.js'

export const points = pgTable('points', {
  id: id(),
  /** Used in URLs: `/manager/[point]`, `/kiosk/[point]`. */
  code: text().notNull().unique(),
  name: text().notNull(),
  country: countryEnum().notNull(),
  timeZone: timeZoneEnum().notNull(),
  currency: currencyEnum().notNull(),
})

export const users = pgTable(
  'users',
  {
    id: id(),
    name: text().notNull().unique(),
    role: roleEnum().notNull(),
    locale: localeEnum().notNull(),
    /** The point a manager runs; nobody else has one. */
    managedPointId: uuid().references(() => points.id),
  },
  (t) => [check('users_manager_point', managerHasPoint(t.role, t.managedPointId))],
)

export const employees = pgTable('employees', {
  id: uuid()
    .primaryKey()
    .references(() => users.id),
  birthDate: date({ mode: 'string' }).notNull(),
  contractWeekMinutes: integer().notNull(),
  /** Unique, so a PIN alone identifies the employee on the kiosk. */
  pinHash: text().notNull().unique(),
})

const employeeId = () =>
  uuid()
    .notNull()
    .references(() => employees.id)

export const employeePoints = pgTable(
  'employee_points',
  {
    employeeId: employeeId(),
    pointId: uuid()
      .notNull()
      .references(() => points.id),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.pointId] })],
)

/** A row means the employee may work the position and is paid this rate from the date. */
export const rates = pgTable(
  'rates',
  {
    employeeId: employeeId(),
    position: positionEnum().notNull(),
    validFrom: date({ mode: 'string' }).notNull(),
    /** Kopecks or groszy. */
    perHour: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.employeeId, t.position, t.validFrom] }),
    check('rates_positive', isPositive(t.perHour)),
  ],
)

/** `weekday` 1 is Monday; an end that is not after the start runs into the next day. */
export const unavailability = pgTable(
  'unavailability',
  {
    id: id(),
    employeeId: employeeId(),
    weekday: integer().notNull(),
    fromMinute: integer().notNull(),
    toMinute: integer().notNull(),
  },
  (t) => [
    check('unavailability_weekday', between(t.weekday, 1, 7)),
    check('unavailability_from', between(t.fromMinute, 0, 1439)),
    check('unavailability_to', between(t.toMinute, 0, 1439)),
  ],
)

export const sessions = pgTable('sessions', {
  /** Hash of the cookie token; the token itself is never stored. */
  tokenHash: text().primaryKey(),
  userId: uuid()
    .notNull()
    .references(() => users.id),
  createdAt: instant().notNull(),
  expiresAt: instant().notNull(),
})
