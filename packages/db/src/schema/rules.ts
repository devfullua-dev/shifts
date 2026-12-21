import { date, integer, pgTable, primaryKey, text, unique } from 'drizzle-orm/pg-core'
import { id } from './columns.js'
import { countryEnum, ruleKindEnum } from './enums.js'

/** Dated rules of ADR 0003; a null country means both. */
export const rules = pgTable(
  'rules',
  {
    id: id(),
    kind: ruleKindEnum().notNull(),
    country: countryEnum(),
    validFrom: date({ mode: 'string' }).notNull(),
    value: integer().notNull(),
  },
  (t) => [unique('rules_kind_country_from').on(t.kind, t.country, t.validFrom).nullsNotDistinct()],
)

export const holidays = pgTable(
  'holidays',
  {
    country: countryEnum().notNull(),
    date: date({ mode: 'string' }).notNull(),
    name: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.country, t.date] })],
)
