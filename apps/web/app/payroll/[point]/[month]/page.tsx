import { apiRoutes, idSchema, monthSchema } from '@shifts/contracts'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Flash, type Search } from '@/components/flash'
import { Form } from '@/components/form'
import { formatInstant } from '@/dates'
import { formatMinutes, formatMoney } from '@/format'
import { getT } from '@/i18n'
import { read } from '@/read'
import { requireUser } from '@/session'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.payroll') }
}

interface Props {
  params: Promise<{ point: string; month: string }>
  searchParams: Search
}

export default async function Period({ params, searchParams }: Props) {
  const raw = await params
  const pointId = idSchema.safeParse(raw.point)
  const month = monthSchema.safeParse(raw.month)
  if (!pointId.success || !month.success) notFound()
  const user = await requireUser('accountant')
  const address = { pointId: pointId.data, month: month.data }
  const [period, t] = await Promise.all([
    read(user, apiRoutes.getPeriod, { params: address }, ['payroll']),
    getT(),
  ])
  const zone = user.points.find((point) => point.id === address.pointId)?.timeZone ?? 'Europe/Kyiv'
  const money = (amount: number) => formatMoney(amount, period.currency)
  const path = `/payroll/${address.pointId}/${address.month}`

  return (
    <>
      <h1>
        {period.pointName}, {period.month}
      </h1>
      <Flash search={searchParams} />
      <p>
        {t(`payroll.status.${period.status}`)}
        {period.closedAt && ` ${formatInstant(period.closedAt, user.locale, zone)}`}
      </p>
      <p>
        <a href={`${path}/csv`} download>
          {t('payroll.csv')}
        </a>
      </p>
      {period.status === 'open' && (
        <Form
          target={{
            form: 'closePeriod',
            params: address,
            topics: ['payroll'],
            points: [address.pointId],
            back: path,
            refusalsThere: true,
          }}
          idempotent
        >
          <button type="submit">{t('payroll.close')}</button>
        </Form>
      )}
      {period.payslips.length === 0 && <p>{t('schedule.none')}</p>}
      {period.payslips.map((slip) => (
        <table key={slip.employee.id}>
          <caption>{slip.employee.name}</caption>
          <thead>
            <tr>
              <th scope="col">{t('payroll.line')}</th>
              <th scope="col">{t('payroll.hours')}</th>
              <th scope="col">{t('payroll.amount')}</th>
            </tr>
          </thead>
          <tbody>
            {slip.lines.map((line, index) => (
              <tr key={index}>
                <th scope="row">
                  {t(`payroll.category.${line.category}`)}
                  {line.correctionId && ` (${line.correctionId.slice(0, 8)})`}
                </th>
                <td>{formatMinutes(line.minutes)}</td>
                <td>{money(line.amount)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">{t('payroll.total')}</th>
              <td />
              <td>{money(slip.total)}</td>
            </tr>
          </tbody>
        </table>
      ))}
    </>
  )
}
