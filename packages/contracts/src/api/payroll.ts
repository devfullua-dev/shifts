import { z } from 'zod'
import { idSchema, instantSchema, monthSchema, personSchema } from '../common.js'
import { defineRoute } from '../http.js'
import { payLineSchema } from '../pay.js'

export const periodSchema = z.strictObject({
  pointId: idSchema,
  pointName: z.string(),
  month: monthSchema,
  status: z.enum(['open', 'closed']),
  closedAt: instantSchema.nullable(),
})

export const payslipSchema = z.strictObject({
  employee: personSchema,
  lines: z.array(
    payLineSchema.extend({
      /** Set on a correction line: the timesheet record that caused it. */
      correctionId: idSchema.nullable(),
    }),
  ),
  total: z.int(),
})

export const periodDetailSchema = periodSchema.extend({
  currency: z.enum(['UAH', 'PLN']),
  payslips: z.array(payslipSchema),
})

const periodParams = z.strictObject({ pointId: idSchema, month: monthSchema })
const periodPath = '/payroll/{pointId}/{month}'

export const payrollRoutes = {
  listPeriods: defineRoute({
    method: 'get',
    path: '/payroll',
    access: 'accountant',
    response: z.strictObject({ periods: z.array(periodSchema) }),
  }),
  getPeriod: defineRoute({
    method: 'get',
    path: periodPath,
    access: 'accountant',
    params: periodParams,
    response: periodDetailSchema,
    problems: ['not_found'],
  }),
  closePeriod: defineRoute({
    method: 'post',
    path: `${periodPath}/close`,
    access: 'accountant',
    params: periodParams,
    response: periodDetailSchema,
    problems: ['not_found', 'period_closed', 'period_not_finished'],
    idempotent: true,
  }),
  exportPeriod: defineRoute({
    method: 'get',
    path: `${periodPath}/csv`,
    access: 'accountant',
    params: periodParams,
    response: 'csv',
    problems: ['not_found'],
  }),
}

export type PeriodView = z.infer<typeof periodSchema>
export type PeriodDetail = z.infer<typeof periodDetailSchema>
export type PayslipView = z.infer<typeof payslipSchema>
