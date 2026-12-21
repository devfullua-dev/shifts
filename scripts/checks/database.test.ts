import { describe, expect, it } from 'vitest'
import { checkColumnTypes, editedMigrations } from './database.ts'

const schema = 'packages/db/src/schema/a.ts'
const migration = 'packages/db/src/sql/migrations/0009_a.sql'

describe('database checks', () => {
  it.each([
    [schema, 'amount: numeric()'],
    [schema, 'rate: doublePrecision()'],
    [schema, 'at: timestamp({ withTimezone: false })'],
    [migration, '"amount" numeric(10, 2) NOT NULL'],
    [migration, '"rate" double precision'],
    [migration, '"at" timestamp NOT NULL'],
    [migration, '"opens" time NOT NULL'],
  ])('rejects in %s: %s', (file, content) => {
    expect(checkColumnTypes(file, content)).toHaveLength(1)
  })

  it('accepts integer money, zoned timestamps, dates and words in comments', () => {
    const content = [
      '-- compares time ranges, not a float timestamp',
      '"at" timestamp with time zone, "day" date, "amount" integer, "zone" "time_zone"',
    ].join('\n')
    expect(checkColumnTypes(migration, content)).toEqual([])
    expect(checkColumnTypes('docs/a.md', 'numeric(')).toEqual([])
  })

  it('accepts only new migration files and the journal', () => {
    const diff = 'A\tm/0002_b.sql\nM\tm/meta/_journal.json\nM\tm/0001_a.sql\nD\tm/0000_x.sql\n'
    expect(editedMigrations(diff)).toHaveLength(2)
    expect(editedMigrations('')).toEqual([])
  })
})
