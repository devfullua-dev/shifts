import type { Locale, ShiftView } from '@shifts/contracts'
import { formatDay } from '../dates'
import { translator } from '../i18n'

/** When, where and as what: also the text that tells one row's buttons from another's. */
export const shiftText = (shift: ShiftView, locale: Locale): string =>
  [
    formatDay(shift.date, locale),
    `${shift.startTime}–${shift.endTime}`,
    translator(locale)(`position.${shift.position}`),
    shift.pointName,
  ].join(', ')
