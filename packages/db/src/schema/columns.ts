import { customType, uuid } from 'drizzle-orm/pg-core'
import { fromDbTimestamp, toDbTimestamp } from '../clock.js'

/**
 * `timestamptz` seen by the code as the domain's `Instant`: milliseconds since the Unix epoch.
 * There are no database defaults for time; every value comes from the application clock.
 */
export const instant = customType<{ data: number; driverData: string }>({
  dataType: () => 'timestamp with time zone',
  toDriver: toDbTimestamp,
  fromDriver: fromDbTimestamp,
})

export const id = () => uuid().primaryKey()
