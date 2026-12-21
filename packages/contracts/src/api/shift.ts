import { z } from 'zod'
import {
  idSchema,
  instantSchema,
  localDateSchema,
  localTimeSchema,
  personSchema,
  positionSchema,
} from '../common.js'

export const shiftSchema = z.strictObject({
  id: idSchema,
  pointId: idSchema,
  pointName: z.string(),
  position: positionSchema,
  /** Local date and wall-clock times of the point; an end not after the start is next day. */
  date: localDateSchema,
  startTime: localTimeSchema,
  endTime: localTimeSchema,
  startsAt: instantSchema,
  endsAt: instantSchema,
  employee: personSchema.nullable(),
  published: z.boolean(),
  noShow: z.boolean(),
  urgent: z.boolean(),
})

export type ShiftView = z.infer<typeof shiftSchema>
