import { z } from 'zod'
import { emptySchema, idSchema, localeSchema, personSchema, roleSchema, timeZoneSchema } from '../common.js'
import { defineRoute } from '../http.js'

export const pointSchema = z.strictObject({
  id: idSchema,
  code: z.string(),
  name: z.string(),
  timeZone: timeZoneSchema,
})

export const meSchema = personSchema.extend({
  role: roleSchema,
  locale: localeSchema,
  /** Points where an employee works or a manager manages; the accountant sees all. */
  points: z.array(pointSchema),
})

export const authRoutes = {
  health: defineRoute({
    method: 'get',
    path: '/health',
    access: 'public',
    response: z.strictObject({ status: z.literal('ok') }),
  }),
  listUsers: defineRoute({
    method: 'get',
    path: '/auth/users',
    access: 'public',
    response: z.strictObject({ users: z.array(personSchema.extend({ role: roleSchema })) }),
  }),
  signIn: defineRoute({
    method: 'post',
    path: '/auth/session',
    access: 'public',
    body: z.strictObject({ userId: idSchema }),
    response: meSchema,
    problems: ['not_found'],
  }),
  me: defineRoute({ method: 'get', path: '/auth/session', access: 'session', response: meSchema }),
  signOut: defineRoute({
    method: 'delete',
    path: '/auth/session',
    access: 'session',
    response: emptySchema,
  }),
  setLocale: defineRoute({
    method: 'put',
    path: '/me/locale',
    access: 'session',
    body: z.strictObject({ locale: localeSchema }),
    response: meSchema,
  }),
}

export type Me = z.infer<typeof meSchema>
