import { index, integer, jsonb, pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core'
import { id, instant } from './columns.js'
import { users } from './people.js'
import { shifts } from './schedule.js'

const userId = () =>
  uuid()
    .notNull()
    .references(() => users.id)

/** `dedupeKey` is what makes every notification arrive exactly once. */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: userId(),
    kind: text().notNull(),
    payload: jsonb().notNull(),
    dedupeKey: text().notNull().unique(),
    createdAt: instant().notNull(),
    requestId: text().notNull(),
  },
  (t) => [index('notifications_user').on(t.userId, t.createdAt)],
)

/** Released shifts waiting to be grouped into one notification per ten minutes. */
export const freeShiftNotices = pgTable(
  'free_shift_notices',
  {
    id: id(),
    userId: userId(),
    shiftId: uuid()
      .notNull()
      .references(() => shifts.id),
    releasedAt: instant().notNull(),
    notificationId: uuid().references(() => notifications.id),
    requestId: text().notNull(),
  },
  (t) => [unique('free_shift_notices_once').on(t.userId, t.shiftId, t.releasedAt)],
)

/** Jobs written in the transaction that causes them, so a lost Redis loses nothing. */
export const jobOutbox = pgTable('job_outbox', {
  id: id(),
  name: text().notNull(),
  payload: jsonb().notNull(),
  requestId: text().notNull(),
  createdAt: instant().notNull(),
  processedAt: instant(),
})

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: userId(),
    key: text().notNull(),
    route: text().notNull(),
    /** Hash of the request body: the same key with another body is a conflict, not a replay. */
    fingerprint: text().notNull(),
    status: integer().notNull(),
    response: jsonb().notNull(),
    createdAt: instant().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
)
