import { apiRoutes } from '@shifts/contracts'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getT } from '@/i18n'
import { read } from '@/read'
import { requireUser } from '@/session'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.payroll') }
}

export default async function Payroll() {
  const user = await requireUser('accountant')
  const [{ periods }, t] = await Promise.all([
    read(user, apiRoutes.listPeriods, {}, ['payroll']),
    getT(),
  ])
  return (
    <>
      <h1>{t('nav.payroll')}</h1>
      {periods.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">
        {periods.map((period) => (
          <li key={`${period.pointId}-${period.month}`}>
            <Link href={`/payroll/${period.pointId}/${period.month}`} prefetch={false}>
              {period.pointName}, {period.month}
            </Link>{' '}
            — {t(`payroll.status.${period.status}`)}
          </li>
        ))}
      </ul>
    </>
  )
}
