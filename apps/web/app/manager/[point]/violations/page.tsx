import { apiRoutes } from '@shifts/contracts'
import type { Metadata } from 'next'
import { formatInstant } from '@/dates'
import { getT } from '@/i18n'
import { requireManager } from '@/manager'
import { read } from '@/read'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.violations') }
}

/** What the published shifts break under the rules in force, so the manager can put it right. */
export default async function Violations({ params }: { params: Promise<{ point: string }> }) {
  const { point: pointId } = await params
  const { user, point } = await requireManager(pointId)
  const [answer, t] = await Promise.all([
    read(user, apiRoutes.listViolations, { params: { pointId } }, ['shifts']),
    getT(),
  ])
  return (
    <>
      <h1>
        {t('nav.violations')}: {point.name}
      </h1>
      {answer.violations.length === 0 && <p>{t('violations.none')}</p>}
      <ul className="cards">
        {answer.violations.map((item) => (
          <li key={`${item.shiftId}-${item.code}-${item.employeeId ?? ''}`}>
            {formatInstant(item.startsAt, user.locale, point.timeZone)},{' '}
            {t(`position.${item.position}`)}: {t(`violation.${item.code}`)}
          </li>
        ))}
      </ul>
    </>
  )
}
