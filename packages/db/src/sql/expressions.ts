/**
 * Raw SQL used by the schema. Drizzle has no builder for check constraint bodies or partial index
 * predicates, so they are written here, next to the only other place raw SQL is allowed.
 */
import { sql, type SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'

export const isPositive = (value: AnyPgColumn): SQL => sql`${value} > 0`

export const between = (value: AnyPgColumn, from: number, to: number): SQL =>
  sql`${value} between ${sql.raw(String(from))} and ${sql.raw(String(to))}`

export const isAfter = (end: AnyPgColumn, start: AnyPgColumn): SQL => sql`${end} > ${start}`

export const isNotBefore = (end: AnyPgColumn, start: AnyPgColumn): SQL => sql`${end} >= ${start}`

export const isMonday = (date: AnyPgColumn): SQL => sql`extract(isodow from ${date}) = 1`

export const isMonth = (month: AnyPgColumn): SQL => sql`${month} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`

export const bothOrNeither = (a: AnyPgColumn, b: AnyPgColumn): SQL =>
  sql`(${a} is null) = (${b} is null)`

export const managerHasPoint = (role: AnyPgColumn, point: AnyPgColumn): SQL =>
  sql`(${role} = 'manager') = (${point} is not null)`

/** A manager entry without a reason and an author is rejected by the database. */
export const managerEntryIsExplained = (
  source: AnyPgColumn,
  reason: AnyPgColumn,
  author: AnyPgColumn,
): SQL =>
  sql`${source} <> 'manager' or (${reason} is not null and btrim(${reason}) <> '' and ${author} is not null)`

export const onlyManagerApprovesEarly = (approved: AnyPgColumn, source: AnyPgColumn): SQL =>
  sql`not ${approved} or ${source} = 'manager'`

export const isNotFromManager = (source: AnyPgColumn): SQL => sql`${source} <> 'manager'`

export const isOpenSwap = (status: AnyPgColumn): SQL => sql`${status} in ('offered', 'accepted')`
