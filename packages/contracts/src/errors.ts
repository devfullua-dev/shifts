import { z } from 'zod'
import { positionSchema } from './common.js'
import { violationCodeSchema } from './rules.js'

/** Every error the API can answer with: the HTTP status and a title for logs and OpenAPI. */
export const problemCatalog = {
  validation: { status: 400, title: 'Invalid request' },
  unauthenticated: { status: 401, title: 'Sign in required' },
  invalid_pin: { status: 401, title: 'Wrong PIN' },
  forbidden: { status: 403, title: 'Not allowed' },
  not_found: { status: 404, title: 'Not found' },
  rule_violation: { status: 409, title: 'Schedule rules are broken' },
  shift_taken: { status: 409, title: 'The shift is already taken' },
  week_state: { status: 409, title: 'The week is in another state' },
  swap_state: { status: 409, title: 'The swap is in another state' },
  swap_expired: { status: 409, title: 'The swap has expired' },
  time_off_state: { status: 409, title: 'The time off request is in another state' },
  period_closed: { status: 409, title: 'The period is already closed' },
  period_not_finished: { status: 409, title: 'The period is not over yet' },
  punch_not_allowed: { status: 409, title: 'No shift accepts this punch now' },
  conflict: { status: 409, title: 'The data changed meanwhile' },
  idempotency_conflict: { status: 409, title: 'The idempotency key was used for another request' },
  payload_too_large: { status: 413, title: 'Request is too large' },
  too_many_requests: { status: 429, title: 'Too many attempts' },
  internal: { status: 500, title: 'Unexpected error' },
} as const

export type ProblemCode = keyof typeof problemCatalog

export const problemCodes = Object.keys(problemCatalog) as ProblemCode[]

export const problemType = (code: ProblemCode): string => `urn:shifts:problem:${code}`

export const violationSchema = z.strictObject({
  code: violationCodeSchema,
  shiftId: z.string(),
  /** `null` for a fault of an empty shift, such as its length. */
  employeeId: z.string().nullable(),
  pointId: z.string(),
  position: positionSchema,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
})

export const fieldErrorSchema = z.strictObject({ path: z.string(), message: z.string() })

/** `application/problem+json`, RFC 9457. */
export const problemSchema = z.strictObject({
  type: z.enum(problemCodes.map(problemType)),
  title: z.string(),
  status: z.int().min(400).max(599),
  requestId: z.string(),
  violations: z.array(violationSchema).optional(),
  fields: z.array(fieldErrorSchema).optional(),
})

export type Violation = z.infer<typeof violationSchema>
export type FieldError = z.infer<typeof fieldErrorSchema>
export type Problem = z.infer<typeof problemSchema>
