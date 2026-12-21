import type { LocalDate, TimeZone } from '@shifts/contracts'
import type { Employee, Shift } from './constraints/model.js'
import { createRulebook } from './rules.js'
import { testRules } from './test-rules.js'
import { localInterval } from './time.js'

export const rulebook = createRulebook(testRules)

export const minutes = (clock: string): number => {
  const [hours, rest] = clock.split(':').map(Number)
  return hours! * 60 + rest!
}

export function shift(
  date: LocalDate,
  from: string,
  to: string,
  patch: Partial<Shift> & { zone?: TimeZone } = {},
): Shift {
  const zone = patch.zone ?? 'Europe/Kyiv'
  return {
    id: `${date} ${from}`,
    pointId: 'podil',
    country: zone === 'Europe/Warsaw' ? 'PL' : 'UA',
    zone,
    position: 'barista',
    ...localInterval(date, minutes(from), minutes(to), zone),
    ...patch,
  }
}

export const employee = (patch: Partial<Employee> = {}): Employee => ({
  id: 'e1',
  birthDate: '2000-01-01',
  positions: ['barista'],
  pointIds: ['podil', 'pechersk'],
  contractMinutes: 2400,
  unavailability: [],
  leaves: [],
  overtimeWeeks: [],
  ...patch,
})
