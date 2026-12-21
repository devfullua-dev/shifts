import { problemCatalog, type FieldError, type ProblemCode, type Violation } from '@shifts/contracts'

export interface ProblemDetails {
  violations?: Violation[]
  fields?: FieldError[]
}

/** An expected refusal; the filter turns it into `application/problem+json`. */
export class ProblemError extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly details: ProblemDetails = {},
  ) {
    super(problemCatalog[code].title)
  }
}
