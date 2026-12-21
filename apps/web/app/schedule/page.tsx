import { apiRoutes, type ShiftView, type SwapView } from '@shifts/contracts'
import type { Metadata } from 'next'
import { Field } from '@/components/field'
import { Flash, type Search } from '@/components/flash'
import { Form } from '@/components/form'
import { NamedButton } from '@/components/named-button'
import { shiftText } from '@/components/shift-line'
import { todayIn } from '@/clock'
import { formatDay, formatInstant } from '@/dates'
import { getT } from '@/i18n'
import { read } from '@/read'
import { requireUser } from '@/session'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.schedule') }
}

export default async function Schedule({ searchParams }: { searchParams: Search }) {
  const user = await requireUser('employee')
  const [mine, open, swaps, timeOff, t] = await Promise.all([
    read(user, apiRoutes.myShifts, {}, ['shifts']),
    read(user, apiRoutes.openShifts, {}, ['shifts']),
    read(user, apiRoutes.listSwaps, {}, ['swaps', 'shifts']),
    read(user, apiRoutes.listTimeOff, {}, ['time-off']),
    getT(),
  ])
  const points = user.points.map((point) => point.id)
  const back = '/schedule'
  const zone = user.points[0]?.timeZone ?? 'Europe/Kyiv'
  const text = (shift: ShiftView) => shiftText(shift, user.locale)
  const offered = new Set(
    swaps.outgoing
      .filter((swap) => swap.status === 'offered' || swap.status === 'accepted')
      .map((swap) => swap.shift.id),
  )

  // Past shifts cannot be traded; today's ones are left to the API to judge.
  const today = todayIn(zone)
  const ahead = mine.shifts.filter((shift) => shift.date >= today)

  const swapItem = (swap: SwapView, incoming: boolean) => (
    <li key={swap.id} aria-labelledby={`swap-${swap.id}`}>
      <p id={`swap-${swap.id}`}>
        {text(swap.shift)} — {swap.from.name} → {swap.to?.name ?? t('swap.anyone')}
        {swap.returnShift && ` (${t('swap.inReturn')}: ${text(swap.returnShift)})`}
      </p>
      <p>
        {t(`swap.status.${swap.status}`)}. {t('swap.expires')}:{' '}
        {formatInstant(swap.expiresAt, user.locale, zone)}
      </p>
      {incoming && swap.status === 'offered' && (
        <Form
          target={{
            form: 'acceptSwap',
            params: { swapId: swap.id },
            topics: ['swaps'],
            points,
            back,
            refusalsThere: true,
          }}
          idempotent
          className="inline"
        >
          <Field name="returnShiftId" label={t('swap.returnShift')}>
            <option value="">{t('swap.nothing')}</option>
            {ahead.map((shift) => (
              <option key={shift.id} value={shift.id}>
                {text(shift)}
              </option>
            ))}
          </Field>
          <NamedButton about={`swap-${swap.id}`}>{t('swap.accept')}</NamedButton>
        </Form>
      )}
      {(swap.status === 'offered' || swap.status === 'accepted') &&
        (!incoming || swap.to?.id === user.id) && (
          <Form
            target={{
              form: 'cancelSwap',
              params: { swapId: swap.id },
              topics: ['swaps'],
              points,
              back,
              refusalsThere: true,
            }}
            idempotent
          >
            <NamedButton about={`swap-${swap.id}`}>
              {t(incoming ? 'swap.decline' : 'swap.cancel')}
            </NamedButton>
          </Form>
        )}
    </li>
  )

  return (
    <>
      <h1>{t('nav.schedule')}</h1>
      <Flash search={searchParams} />

      <h2>{t('schedule.mine')}</h2>
      {mine.shifts.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">
        {mine.shifts.map((shift) => (
          <li key={shift.id} aria-labelledby={`mine-${shift.id}`}>
            <p id={`mine-${shift.id}`}>{text(shift)}</p>
            {shift.date >= today && !offered.has(shift.id) && (
              <Form
                target={{
                  form: 'offerSwap',
                  topics: ['swaps'],
                  points: [shift.pointId],
                  back,
                  refusalsThere: true,
                }}
                idempotent
                className="inline"
              >
                <input type="hidden" name="shiftId" value={shift.id} />
                <Field name="toEmployeeId" label={t('swap.colleague')}>
                  <option value="">{t('swap.anyone')}</option>
                  {swaps.colleagues.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </Field>
                <NamedButton about={`mine-${shift.id}`}>{t('swap.offer')}</NamedButton>
              </Form>
            )}
          </li>
        ))}
      </ul>

      <h2>{t('schedule.open')}</h2>
      {open.shifts.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">
        {open.shifts.map((shift) => (
          <li key={shift.id} aria-labelledby={`open-${shift.id}`}>
            <p id={`open-${shift.id}`}>
              {shift.urgent && <strong>{t('schedule.urgent')} </strong>}
              {text(shift)}
            </p>
            <Form
              target={{
                form: 'claimShift',
                params: { shiftId: shift.id },
                topics: ['shifts', 'timesheet'],
                points: [shift.pointId],
                back,
                refusalsThere: true,
              }}
              idempotent
            >
              <NamedButton about={`open-${shift.id}`}>{t('schedule.claim')}</NamedButton>
            </Form>
          </li>
        ))}
      </ul>

      <h2>{t('swap.incoming')}</h2>
      {swaps.incoming.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">{swaps.incoming.map((swap) => swapItem(swap, true))}</ul>
      <h2>{t('swap.outgoing')}</h2>
      {swaps.outgoing.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">{swaps.outgoing.map((swap) => swapItem(swap, false))}</ul>

      <h2>{t('timeOff.title')}</h2>
      <Form
        target={{ form: 'requestTimeOff', topics: ['time-off'], points, back }}
        idempotent
        className="inline"
      >
        <Field name="from" label={t('form.from')} type="date" />
        <Field name="to" label={t('form.to')} type="date" />
        <button type="submit">{t('timeOff.request')}</button>
      </Form>
      <ul className="cards">
        {timeOff.requests.map((request) => (
          <li key={request.id}>
            {formatDay(request.from, user.locale)} – {formatDay(request.to, user.locale)}:{' '}
            {t(`timeOff.status.${request.status}`)}
          </li>
        ))}
      </ul>
    </>
  )
}
