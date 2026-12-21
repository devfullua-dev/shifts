/** Only the error class and code are logged: driver messages carry query parameters. */
export function describeError(error: unknown): { name: string; code?: string } {
  if (!(error instanceof Error)) return { name: 'unknown' }
  const cause = error.cause instanceof Error ? error.cause : error
  const code = 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined
  return { name: error.name, ...(code === undefined ? {} : { code }) }
}
