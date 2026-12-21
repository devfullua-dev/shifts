import { z } from 'zod'
import { countrySchema, localDateSchema } from './common.js'

export const ruleKindSchema = z.enum([
  'min_shift_minutes',
  'max_shift_minutes',
  'min_rest_minutes',
  'max_consecutive_days',
  'max_week_minutes',
  'overtime_week_minutes',
  'adult_age',
  'minor_night_start',
  'minor_night_end',
  'minor_max_day_minutes',
  'night_start',
  'night_end',
  'night_premium_percent',
  'holiday_percent',
  'overtime_percent',
  'early_punch_minutes',
  'late_grace_minutes',
  'no_show_minutes',
  'auto_out_minutes',
  'swap_expiry_minutes',
  'break_after_minutes',
  'break_minutes',
  'overtime_day_minutes',
])

export const ruleSchema = z.strictObject({
  kind: ruleKindSchema,
  country: countrySchema.nullable(),
  validFrom: localDateSchema,
  value: z.int().nonnegative(),
})

export const violationCodeSchema = z.enum([
  'shift_length',
  'not_qualified',
  'not_at_point',
  'overlap',
  'rest',
  'consecutive_days',
  'week_limit',
  'overtime_unconfirmed',
  'unavailable_weekly',
  'unavailable_leave',
  'minor_night',
  'minor_day_limit',
])

export type RuleKind = z.infer<typeof ruleKindSchema>
export type Rule = z.infer<typeof ruleSchema>
export type ViolationCode = z.infer<typeof violationCodeSchema>
