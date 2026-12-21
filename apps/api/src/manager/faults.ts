import { checkSchedule, type Employee, type Rulebook, type Shift, type Violation } from '@shifts/domain'

/**
 * What is wrong with a shift nobody holds: its length. The domain checker decides, asked about
 * somebody who may work anything.
 */
export function emptyShiftFaults(shift: Shift, rulebook: Rulebook): Violation[] {
  const anybody: Employee = {
    id: '',
    birthDate: '1900-01-01',
    positions: [shift.position],
    pointIds: [shift.pointId],
    contractMinutes: 0,
    unavailability: [],
    leaves: [],
    overtimeWeeks: [],
  }
  return checkSchedule(anybody, [shift], rulebook).filter((item) => item.code === 'shift_length')
}
