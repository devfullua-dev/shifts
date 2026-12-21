import type { ProblemCode, ViolationCode } from '@shifts/contracts'

export interface Refusal {
  code: ProblemCode | 'unavailable'
  violations: { code: ViolationCode; shift: string }[]
}

export interface FormState {
  invalid: string[]
  refusal: Refusal | null
  /** Text of a success that stays on the form, such as a punch. */
  done: string | null
  /** What was entered, to keep it after a refusal without JavaScript. */
  values: Record<string, string>
}

export const emptyState: FormState = { invalid: [], refusal: null, done: null, values: {} }

const secret = new Set(['pin'])

export function enteredValues(names: string[], data: FormData): Record<string, string> {
  const values: Record<string, string> = {}
  for (const name of names) {
    const value = data.get(name)
    if (typeof value === 'string' && !secret.has(name)) values[name] = value
  }
  return values
}
