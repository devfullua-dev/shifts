import { apiRoutes } from '@shifts/contracts'
import type { Metadata } from 'next'
import { Flash, type Search } from '@/components/flash'
import { Form } from '@/components/form'
import { NamedButton } from '@/components/named-button'
import { shiftText } from '@/components/shift-line'
import { formatDay } from '@/dates'
import { getT } from '@/i18n'
import { requireManager } from '@/manager'
import { read } from '@/read'
import type { Target } from '../../../actions'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.requests') }
}

interface Props {
  params: Promise<{ point: string }>
  searchParams: Search
}

export default async function Requests({ params, searchParams }: Props) {
  const { point: pointId } = await params
  const { user, point } = await requireManager(pointId)
  const [requests, t] = await Promise.all([
    read(user, apiRoutes.listRequests, { params: { pointId } }, ['swaps', 'time-off', 'shifts']),
    getT(),
  ])
  const common = {
    points: [pointId],
    back: `/manager/${pointId}/requests`,
    refusalsThere: true,
    zone: point.timeZone,
  }

  const decision = (target: Target, about: string) => (
    <Form target={target} idempotent className="inline">
      <NamedButton about={about} name="approve" value="true">
        {t('requests.approve')}
      </NamedButton>
      <NamedButton about={about} name="approve" value="false">
        {t('requests.reject')}
      </NamedButton>
    </Form>
  )

  return (
    <>
      <h1>{t('nav.requests')}</h1>
      <Flash search={searchParams} />

      <h2>{t('requests.swaps')}</h2>
      {requests.swaps.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">
        {requests.swaps.map((swap) => (
          <li key={swap.id} aria-labelledby={`swap-${swap.id}`}>
            <p id={`swap-${swap.id}`}>
              {shiftText(swap.shift, user.locale)} — {swap.from.name} →{' '}
              {swap.acceptedBy?.name ?? swap.to?.name ?? t('swap.anyone')}
              {swap.returnShift &&
                ` (${t('swap.inReturn')}: ${shiftText(swap.returnShift, user.locale)})`}
            </p>
            <p>{t(`swap.status.${swap.status}`)}</p>
            {swap.status === 'accepted' &&
              decision(
                {
                  form: 'decideSwap',
                  params: { pointId, swapId: swap.id },
                  topics: ['swaps', 'shifts', 'timesheet'],
                  ...common,
                },
                `swap-${swap.id}`,
              )}
          </li>
        ))}
      </ul>

      <h2>{t('timeOff.title')}</h2>
      {requests.timeOff.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">
        {requests.timeOff.map((request) => (
          <li key={request.id} aria-labelledby={`off-${request.id}`}>
            <p id={`off-${request.id}`}>
              {request.employee.name}: {formatDay(request.from, user.locale)} –{' '}
              {formatDay(request.to, user.locale)}
            </p>
            <p>{t(`timeOff.status.${request.status}`)}</p>
            {request.status === 'pending' &&
              decision(
                {
                  form: 'decideTimeOff',
                  params: { pointId, timeOffId: request.id },
                  topics: ['time-off', 'shifts', 'timesheet'],
                  ...common,
                },
                `off-${request.id}`,
              )}
          </li>
        ))}
      </ul>
    </>
  )
}
