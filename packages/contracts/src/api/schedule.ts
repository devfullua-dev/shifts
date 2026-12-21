import { z } from 'zod'
import {
  emptySchema,
  idSchema,
  instantSchema,
  localDateSchema,
  personSchema,
  reasonSchema,
} from '../common.js'
import { defineRoute } from '../http.js'
import { shiftSchema } from './shift.js'

export const swapStatusSchema = z.enum([
  'offered',
  'accepted',
  'approved',
  'declined',
  'cancelled',
  'expired',
])

export const swapSchema = z.strictObject({
  id: idSchema,
  status: swapStatusSchema,
  shift: shiftSchema,
  from: personSchema,
  /** `null` offers the shift to everybody who may hold it. */
  to: personSchema.nullable(),
  acceptedBy: personSchema.nullable(),
  /** The shift the colleague gives in exchange, if any. */
  returnShift: shiftSchema.nullable(),
  expiresAt: instantSchema,
})

export const timeOffStatusSchema = z.enum(['pending', 'approved', 'declined', 'cancelled'])

export const timeOffSchema = z.strictObject({
  id: idSchema,
  employee: personSchema,
  from: localDateSchema,
  to: localDateSchema,
  reason: z.string().nullable(),
  status: timeOffStatusSchema,
})

const swapParams = z.strictObject({ swapId: idSchema })

export const scheduleRoutes = {
  myShifts: defineRoute({
    method: 'get',
    path: '/schedule/shifts',
    access: 'employee',
    response: z.strictObject({ shifts: z.array(shiftSchema) }),
  }),
  openShifts: defineRoute({
    method: 'get',
    path: '/schedule/open-shifts',
    access: 'employee',
    response: z.strictObject({ shifts: z.array(shiftSchema) }),
  }),
  claimShift: defineRoute({
    method: 'post',
    path: '/shifts/{shiftId}/claim',
    access: 'employee',
    params: z.strictObject({ shiftId: idSchema }),
    response: shiftSchema,
    problems: ['not_found', 'shift_taken', 'rule_violation'],
    idempotent: true,
  }),
  listSwaps: defineRoute({
    method: 'get',
    path: '/swaps',
    access: 'employee',
    response: z.strictObject({
      incoming: z.array(swapSchema),
      outgoing: z.array(swapSchema),
      colleagues: z.array(personSchema),
    }),
  }),
  offerSwap: defineRoute({
    method: 'post',
    path: '/swaps',
    access: 'employee',
    body: z.strictObject({ shiftId: idSchema, toEmployeeId: idSchema.nullable() }),
    response: swapSchema,
    problems: ['not_found', 'swap_state', 'swap_expired', 'rule_violation'],
    idempotent: true,
  }),
  acceptSwap: defineRoute({
    method: 'post',
    path: '/swaps/{swapId}/accept',
    access: 'employee',
    params: swapParams,
    body: z.strictObject({ returnShiftId: idSchema.nullable() }),
    response: swapSchema,
    problems: ['not_found', 'swap_state', 'swap_expired', 'rule_violation'],
    idempotent: true,
  }),
  cancelSwap: defineRoute({
    method: 'post',
    path: '/swaps/{swapId}/cancel',
    access: 'employee',
    params: swapParams,
    response: swapSchema,
    problems: ['not_found', 'swap_state'],
    idempotent: true,
  }),
  listTimeOff: defineRoute({
    method: 'get',
    path: '/time-off',
    access: 'employee',
    response: z.strictObject({ requests: z.array(timeOffSchema) }),
  }),
  requestTimeOff: defineRoute({
    method: 'post',
    path: '/time-off',
    access: 'employee',
    body: z
      .strictObject({ from: localDateSchema, to: localDateSchema, reason: reasonSchema.nullable() })
      .refine((value) => value.from <= value.to, { path: ['to'], message: 'ends before start' }),
    response: timeOffSchema,
    problems: ['time_off_state'],
    idempotent: true,
  }),
  cancelTimeOff: defineRoute({
    method: 'delete',
    path: '/time-off/{timeOffId}',
    access: 'employee',
    params: z.strictObject({ timeOffId: idSchema }),
    response: emptySchema,
    problems: ['not_found', 'time_off_state'],
  }),
}

export type SwapView = z.infer<typeof swapSchema>
export type TimeOffView = z.infer<typeof timeOffSchema>
