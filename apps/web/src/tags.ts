/** What a cached read shows; an action names only what it changed (ADR 0009). */
export type Topic = 'shifts' | 'swaps' | 'time-off' | 'timesheet' | 'payroll'

export const tagsOf = (topics: Topic[], pointIds: string[]): string[] =>
  topics.flatMap((topic) => pointIds.map((point) => `${topic}:${point}`))
