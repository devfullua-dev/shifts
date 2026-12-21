import { z } from 'zod'
import {
  emptySchema,
  idSchema,
  instantSchema,
  localDateSchema,
  localTimeSchema,
  personSchema,
  positionSchema,
  weekStartSchema,
} from '../common.js'
import { defineRoute } from '../http.js'
import { violationSchema } from '../errors.js'
import { violationCodeSchema } from '../rules.js'
import { swapSchema, timeOffSchema } from './schedule.js'
import { shiftSchema } from './shift.js'

export const weekSchema = z.strictObject({
  pointId: idSchema,
  pointName: z.string(),
  weekStart: localDateSchema,
  status: z.enum(['draft', 'published']),
  shifts: z.array(
    shiftSchema.extend({
      violations: z.array(violationCodeSchema),
      /** For an empty place of a draft: who may not take it and why. */
      refusals: z.array(
        z.strictObject({ employeeId: idSchema, codes: z.array(violationCodeSchema) }),
      ),
    }),
  ),
  employees: z.array(
    personSchema.extend({
      positions: z.array(positionSchema),
      minutes: z.int().nonnegative(),
      contractMinutes: z.int().nonnegative(),
      overtimeConfirmed: z.boolean(),
    }),
  ),
  demand: z.array(
    z.strictObject({
      date: localDateSchema,
      startTime: localTimeSchema,
      endTime: localTimeSchema,
      position: positionSchema,
      required: z.int().nonnegative(),
      covered: z.int().nonnegative(),
    }),
  ),
})

const shiftBody = z.strictObject({
  position: positionSchema,
  date: localDateSchema,
  startTime: localTimeSchema,
  endTime: localTimeSchema,
  employeeId: idSchema.nullable(),
})

const pointParams = z.strictObject({ pointId: idSchema })
const weekParams = z.strictObject({ pointId: idSchema, weekStart: weekStartSchema })
const shiftParams = z.strictObject({ pointId: idSchema, shiftId: idSchema })
const week = { access: 'manager', params: weekParams, response: weekSchema } as const
const weekPath = '/points/{pointId}/weeks/{weekStart}'
const shiftPath = '/points/{pointId}/shifts/{shiftId}'

export const managerRoutes = {
  getWeek: defineRoute({ ...week, method: 'get', path: weekPath, problems: ['not_found'] }),
  createShift: defineRoute({
    ...week,
    method: 'post',
    path: `${weekPath}/shifts`,
    body: shiftBody,
    problems: ['not_found', 'rule_violation', 'conflict'],
    idempotent: true,
  }),
  updateShift: defineRoute({
    method: 'put',
    path: shiftPath,
    access: 'manager',
    params: shiftParams,
    body: shiftBody,
    response: shiftSchema,
    problems: ['not_found', 'rule_violation', 'conflict'],
  }),
  deleteShift: defineRoute({
    method: 'delete',
    path: shiftPath,
    access: 'manager',
    params: shiftParams,
    response: emptySchema,
    problems: ['not_found', 'conflict'],
  }),
  fillWeek: defineRoute({
    ...week,
    method: 'post',
    path: `${weekPath}/fill`,
    problems: ['not_found', 'week_state', 'conflict'],
    idempotent: true,
  }),
  publishWeek: defineRoute({
    ...week,
    method: 'post',
    path: `${weekPath}/publish`,
    problems: ['not_found', 'week_state', 'rule_violation'],
    idempotent: true,
  }),
  confirmOvertime: defineRoute({
    ...week,
    method: 'put',
    path: `${weekPath}/overtime`,
    body: z.strictObject({ employeeId: idSchema, confirmed: z.boolean() }),
    problems: ['not_found', 'rule_violation'],
  }),
  listChanges: defineRoute({
    method: 'get',
    path: `${weekPath}/changes`,
    access: 'manager',
    params: weekParams,
    response: z.strictObject({
      changes: z.array(
        z.strictObject({
          at: instantSchema,
          by: personSchema,
          action: z.enum(['created', 'updated', 'deleted']),
          shiftId: idSchema,
        }),
      ),
    }),
    problems: ['not_found'],
  }),
  listViolations: defineRoute({
    method: 'get',
    path: '/points/{pointId}/violations',
    access: 'manager',
    params: pointParams,
    response: z.strictObject({ violations: z.array(violationSchema) }),
    problems: ['not_found'],
  }),
  listRequests: defineRoute({
    method: 'get',
    path: '/points/{pointId}/requests',
    access: 'manager',
    params: pointParams,
    response: z.strictObject({ swaps: z.array(swapSchema), timeOff: z.array(timeOffSchema) }),
    problems: ['not_found'],
  }),
  decideSwap: defineRoute({
    method: 'post',
    path: '/points/{pointId}/swaps/{swapId}',
    access: 'manager',
    params: z.strictObject({ pointId: idSchema, swapId: idSchema }),
    body: z.strictObject({ approve: z.boolean() }),
    response: swapSchema,
    problems: ['not_found', 'swap_state', 'swap_expired', 'rule_violation'],
    idempotent: true,
  }),
  decideTimeOff: defineRoute({
    method: 'post',
    path: '/points/{pointId}/time-off/{timeOffId}',
    access: 'manager',
    params: z.strictObject({ pointId: idSchema, timeOffId: idSchema }),
    body: z.strictObject({ approve: z.boolean() }),
    response: timeOffSchema,
    problems: ['not_found', 'time_off_state'],
    idempotent: true,
  }),
}

export type WeekView = z.infer<typeof weekSchema>
