import { z } from 'zod'

/** `notifications.kind` and `payload` of everything the worker writes; `api` reads them back. */
export const jobNotificationSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('no_show'),
    payload: z.strictObject({ shiftId: z.uuid(), employeeId: z.uuid() }),
  }),
  z.strictObject({
    kind: z.literal('swap_expired'),
    payload: z.strictObject({ swapId: z.uuid(), shiftId: z.uuid() }),
  }),
  z.strictObject({
    kind: z.literal('free_shifts'),
    payload: z.strictObject({ shiftIds: z.array(z.uuid()).min(1) }),
  }),
])

export type JobNotification = z.infer<typeof jobNotificationSchema>
