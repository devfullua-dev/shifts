import type { Locale, Me } from '@shifts/contracts'
import type { apiRoutes } from '@shifts/contracts'
import type { DataOf } from './api'
import { shiftText } from './components/shift-line'
import { formatInstant } from './dates'
import { translator } from './i18n'

export interface Notice {
  id: string
  title: string
  at: string
  shifts: string[]
}

type Item = DataOf<typeof apiRoutes.listNotifications>['notifications'][number]

/** A notification as text, the same for the rendered page and for the live stream. */
export function noticeOf(item: Item, user: Me): Notice {
  const locale: Locale = user.locale
  return {
    id: item.id,
    title: translator(locale)(`notice.${item.type}`),
    at: formatInstant(item.createdAt, locale, user.points[0]?.timeZone ?? 'Europe/Kyiv'),
    shifts: item.shifts.map((shift) => shiftText(shift, locale)),
  }
}
