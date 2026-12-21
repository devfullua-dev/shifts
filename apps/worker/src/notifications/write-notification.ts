import { jobNotificationSchema, type JobNotification } from '@shifts/contracts'
import { currentRequestId, notifications, type Transaction } from '@shifts/db'

export interface NotificationDraft {
  userId: string
  dedupeKey: string
  createdAt: number
  /** The request that caused it; the current job when omitted. */
  requestId?: string
}

/** Returns the new id, or nothing when this notification already exists. */
export async function writeNotification(
  transaction: Transaction,
  draft: NotificationDraft,
  content: JobNotification,
): Promise<string | undefined> {
  const { kind, payload } = jobNotificationSchema.parse(content)
  const [row] = await transaction
    .insert(notifications)
    .values({ requestId: currentRequestId(), ...draft, kind, payload, id: crypto.randomUUID() })
    .onConflictDoNothing()
    .returning({ id: notifications.id })
  return row?.id
}
