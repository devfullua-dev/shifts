import { z } from 'zod'

export const payCategorySchema = z.enum(['base', 'night', 'holiday', 'overtime', 'correction'])

/** Money is an integer number of kopecks or groszy; a correction may be negative. */
export const payLineSchema = z.strictObject({
  category: payCategorySchema,
  minutes: z.int().nonnegative(),
  amount: z.int(),
})

export type PayCategory = z.infer<typeof payCategorySchema>
export type PayLine = z.infer<typeof payLineSchema>
