import { z } from 'zod'

export const countrySchema = z.enum(['UA', 'PL'])
export const timeZoneSchema = z.enum(['Europe/Kyiv', 'Europe/Warsaw'])
export const positionSchema = z.enum(['barista', 'senior_barista', 'cashier'])
export const localDateSchema = z.iso.date()

export type Country = z.infer<typeof countrySchema>
export type TimeZone = z.infer<typeof timeZoneSchema>
export type Position = z.infer<typeof positionSchema>
export type LocalDate = z.infer<typeof localDateSchema>

/** Ids are uuids; anything else never reaches the database. */
export const idSchema = z.guid()
export const instantSchema = z.iso.datetime()
export const localTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)

const dayMs = 86_400_000

/** A week is identified by its Monday; day 0 of the Unix epoch was a Thursday. */
export const weekStartSchema = localDateSchema.refine(
  (date) => (Date.parse(date) / dayMs + 3) % 7 === 0,
  'must be a Monday',
)

export const localeSchema = z.enum(['uk', 'pl'])
export const roleSchema = z.enum(['employee', 'manager', 'accountant'])
export const reasonSchema = z.string().trim().min(3).max(500)

export const personSchema = z.strictObject({ id: idSchema, name: z.string() })
export const emptySchema = z.strictObject({})

export type Locale = z.infer<typeof localeSchema>
export type Role = z.infer<typeof roleSchema>
export type Person = z.infer<typeof personSchema>
