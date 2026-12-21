import { z } from 'zod'

export const countrySchema = z.enum(['UA', 'PL'])
export const timeZoneSchema = z.enum(['Europe/Kyiv', 'Europe/Warsaw'])
export const positionSchema = z.enum(['barista', 'senior_barista', 'cashier'])
export const localDateSchema = z.iso.date()

export type Country = z.infer<typeof countrySchema>
export type TimeZone = z.infer<typeof timeZoneSchema>
export type Position = z.infer<typeof positionSchema>
export type LocalDate = z.infer<typeof localDateSchema>
