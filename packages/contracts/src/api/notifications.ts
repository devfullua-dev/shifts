import { z } from 'zod'
import { idSchema, instantSchema } from '../common.js'
import { defineRoute } from '../http.js'
import { shiftSchema } from './shift.js'

export const notificationTypeSchema = z.enum([
  'schedule_published',
  'schedule_changed',
  'free_shifts',
  'no_show',
  'swap_offered',
  'swap_accepted',
  'swap_approved',
  'swap_declined',
  'swap_expired',
  'time_off_approved',
  'time_off_declined',
  'shifts_released',
])

export const notificationRoutes = {
  listNotifications: defineRoute({
    method: 'get',
    path: '/notifications',
    access: 'session',
    /** Only what is newer than the notification the client already has. */
    query: z.strictObject({ after: idSchema.optional() }),
    problems: ['not_found'],
    response: z.strictObject({
      notifications: z.array(
        z.strictObject({
          id: idSchema,
          type: notificationTypeSchema,
          createdAt: instantSchema,
          shifts: z.array(shiftSchema),
        }),
      ),
    }),
  }),
}

export type NotificationType = z.infer<typeof notificationTypeSchema>
