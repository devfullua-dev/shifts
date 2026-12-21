import {
  countrySchema,
  payCategorySchema,
  positionSchema,
  ruleKindSchema,
  timeZoneSchema,
} from '@shifts/contracts'
import { pgEnum } from 'drizzle-orm/pg-core'

export const countryEnum = pgEnum('country', countrySchema.enum)
export const timeZoneEnum = pgEnum('time_zone', timeZoneSchema.enum)
export const positionEnum = pgEnum('position', positionSchema.enum)
export const ruleKindEnum = pgEnum('rule_kind', ruleKindSchema.enum)
export const payCategoryEnum = pgEnum('pay_category', payCategorySchema.enum)

export const currencyEnum = pgEnum('currency', ['UAH', 'PLN'])
export const roleEnum = pgEnum('user_role', ['employee', 'manager', 'accountant'])
export const localeEnum = pgEnum('locale', ['uk', 'pl'])
export const weekStatusEnum = pgEnum('week_status', ['draft', 'published'])
export const timeOffStatusEnum = pgEnum('time_off_status', ['pending', 'approved', 'rejected'])
export const swapStatusEnum = pgEnum('swap_status', [
  'offered',
  'accepted',
  'approved',
  'rejected',
  'declined',
  'cancelled',
  'expired',
])
export const punchKindEnum = pgEnum('punch_kind', ['in', 'out', 'break'])
export const punchSourceEnum = pgEnum('punch_source', ['kiosk', 'auto', 'manager'])
