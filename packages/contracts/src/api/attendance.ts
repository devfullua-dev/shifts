import { z } from 'zod'
import {
  idSchema,
  instantSchema,
  localDateSchema,
  localTimeSchema,
  personSchema,
  reasonSchema,
  timeZoneSchema,
} from '../common.js'
import { defineRoute } from '../http.js'
import { shiftSchema } from './shift.js'

export const pinSchema = z.string().regex(/^\d{4}$/)
export const punchKindSchema = z.enum(['in', 'out', 'break'])

const punchSchema = z.strictObject({
  at: instantSchema,
  source: z.enum(['kiosk', 'auto', 'correction']),
})

export const timesheetRowSchema = z.strictObject({
  shift: shiftSchema,
  in: punchSchema.nullable(),
  out: punchSchema.nullable(),
  late: z.boolean(),
  noShow: z.boolean(),
  /** Who failed to come, even after the shift was taken by somebody else. */
  absent: personSchema.nullable(),
  needsReview: z.boolean(),
  earlyApproved: z.boolean(),
  /** When the unpaid break was marked on the tablet or set by the manager. */
  breakAt: instantSchema.nullable(),
  /** The break is taken off pay although nobody marked it. */
  autoBreak: z.boolean(),
  corrections: z.array(
    z.strictObject({ at: instantSchema, by: personSchema, reason: z.string() }),
  ),
})

const target = { shiftId: idSchema, employeeId: idSchema, reason: reasonSchema }

/** A manager changes the timesheet only by adding a record that says why. */
export const correctionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('punch'),
    ...target,
    punch: punchKindSchema,
    date: localDateSchema,
    time: localTimeSchema,
  }),
  z.strictObject({ kind: z.literal('approve_early'), ...target }),
])

export const attendanceRoutes = {
  getKioskPoint: defineRoute({
    method: 'get',
    path: '/kiosk/{pointId}',
    access: 'public',
    params: z.strictObject({ pointId: idSchema }),
    response: z.strictObject({ name: z.string(), timeZone: timeZoneSchema }),
    problems: ['not_found'],
  }),
  kioskPunch: defineRoute({
    method: 'post',
    path: '/kiosk/{pointId}/punches',
    access: 'public',
    params: z.strictObject({ pointId: idSchema }),
    body: z.strictObject({ pin: pinSchema, punch: punchKindSchema }),
    response: z.strictObject({ employeeName: z.string(), punch: punchKindSchema, at: instantSchema }),
    problems: ['not_found', 'invalid_pin', 'punch_not_allowed', 'too_many_requests'],
    idempotent: true,
  }),
  getTimesheet: defineRoute({
    method: 'get',
    path: '/points/{pointId}/timesheet',
    access: 'manager',
    params: z.strictObject({ pointId: idSchema }),
    query: z.strictObject({ from: localDateSchema, to: localDateSchema }),
    response: z.strictObject({ rows: z.array(timesheetRowSchema) }),
    problems: ['not_found'],
  }),
  correctAttendance: defineRoute({
    method: 'post',
    path: '/points/{pointId}/corrections',
    access: 'manager',
    params: z.strictObject({ pointId: idSchema }),
    body: correctionSchema,
    response: timesheetRowSchema,
    problems: ['not_found', 'conflict'],
    idempotent: true,
  }),
}

export type TimesheetRow = z.infer<typeof timesheetRowSchema>
export type Correction = z.infer<typeof correctionSchema>
export type PunchKind = z.infer<typeof punchKindSchema>
