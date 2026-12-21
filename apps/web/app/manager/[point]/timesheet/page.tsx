import { apiRoutes, localDateSchema, type Locale, type TimesheetRow } from '@shifts/contracts'
import type { Metadata } from 'next'
import { Field } from '@/components/field'
import { Flash, type Search } from '@/components/flash'
import { Form } from '@/components/form'
import { NamedButton } from '@/components/named-button'
import { shiftText } from '@/components/shift-line'
import { todayIn } from '@/clock'
import { addDays, formatInstant } from '@/dates'
import { getT, translator } from '@/i18n'
import { requireManager } from '@/manager'
import { read } from '@/read'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.timesheet') }
}

/** An absent bound means the last two weeks; a damaged one is an error, never a guess. */
function rangeOf(from: unknown, to: unknown, today: string) {
  const start = localDateSchema.safeParse(from ?? addDays(today, -13))
  const end = localDateSchema.safeParse(to ?? today)
  return start.success && end.success && start.data <= end.data
    ? { from: start.data, to: end.data }
    : undefined
}

interface RowProps {
  row: TimesheetRow
  locale: Locale
  zone: string
  pointId: string
  back: string
}

function Row({ row, locale, zone, pointId, back }: RowProps) {
  const t = translator(locale)
  const { shift } = row
  const person = shift.employee ?? row.absent
  const label = `row-${shift.id}`
  const punch = (value: TimesheetRow['in']) =>
    value
      ? `${formatInstant(value.at, locale, zone)} (${t(`timesheet.source.${value.source}`)})`
      : '—'
  const flags = [
    row.late && t('timesheet.late'),
    row.noShow && `${t('timesheet.noShow')}${row.absent ? `: ${row.absent.name}` : ''}`,
    row.needsReview && t('timesheet.needsReview'),
    row.earlyApproved && t('timesheet.earlyApproved'),
    row.autoBreak && t('timesheet.autoBreak'),
  ].filter(Boolean)
  const target = {
    form: 'correctAttendance' as const,
    params: { pointId },
    topics: ['timesheet' as const, 'payroll' as const],
    points: [pointId],
    back,
    zone,
  }
  const hidden = (kind: string) => (
    <>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="shiftId" value={shift.id} />
      <input type="hidden" name="employeeId" value={person?.id ?? ''} />
    </>
  )

  return (
    <li aria-labelledby={label}>
      <p id={label}>
        {shiftText(shift, locale)}, {person?.name ?? t('week.free')}
      </p>
      <p>
        {t('kiosk.in')}: {punch(row.in)}; {t('kiosk.out')}: {punch(row.out)}
      </p>
      {row.breakAt && (
        <p>
          {t('timesheet.break')}: {formatInstant(row.breakAt, locale, zone)}
        </p>
      )}
      {flags.length > 0 && <p className="error">{flags.join('. ')}</p>}
      {row.corrections.length > 0 && (
        <ul>
          {row.corrections.map((item) => (
            <li key={`${item.at}-${item.reason}`}>
              {formatInstant(item.at, locale, zone)}, {item.by.name}: {item.reason}
            </li>
          ))}
        </ul>
      )}
      {person && (
        <details>
          <summary aria-describedby={label}>{t('timesheet.correct')}</summary>
          <Form target={target} idempotent className="inline">
            {hidden('punch')}
            <Field name="punch" label={t('timesheet.punch')}>
              <option value="in">{t('kiosk.in')}</option>
              <option value="out">{t('kiosk.out')}</option>
            </Field>
            <Field name="date" label={t('week.date')} type="date" defaultValue={shift.date} />
            <Field name="time" label={t('week.time')} type="time" />
            <Field name="reason" label={t('timesheet.reason')} />
            <NamedButton about={label}>{t('timesheet.save')}</NamedButton>
          </Form>
          {!row.earlyApproved && (
            <Form target={target} idempotent className="inline">
              {hidden('approve_early')}
              <Field name="reason" label={t('timesheet.earlyReason')} />
              <NamedButton about={label}>{t('timesheet.approveEarly')}</NamedButton>
            </Form>
          )}
        </details>
      )}
    </li>
  )
}

interface Props {
  params: Promise<{ point: string }>
  searchParams: Search
}

export default async function Timesheet({ params, searchParams }: Props) {
  const { point: pointId } = await params
  const { user, point } = await requireManager(pointId)
  const search = await searchParams
  const t = await getT()
  const range = rangeOf(search.from, search.to, todayIn(point.timeZone))
  const answer =
    range &&
    (await read(user, apiRoutes.getTimesheet, { params: { pointId }, query: range }, [
      'timesheet',
      'shifts',
    ]))
  const back = `/manager/${pointId}/timesheet${range ? `?from=${range.from}&to=${range.to}` : ''}`

  return (
    <>
      <h1>
        {t('nav.timesheet')}: {point.name}
      </h1>
      <Flash search={searchParams} />
      <form className="inline">
        <div className="field">
          <label htmlFor="from">{t('form.from')}</label>
          <input id="from" name="from" type="date" defaultValue={range?.from} />
        </div>
        <div className="field">
          <label htmlFor="to">{t('form.to')}</label>
          <input id="to" name="to" type="date" defaultValue={range?.to} />
        </div>
        <button type="submit">{t('timesheet.show')}</button>
      </form>
      {!range && (
        <p role="alert" className="error">
          {t('timesheet.badRange')}
        </p>
      )}
      {answer && answer.rows.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">
        {answer?.rows.map((row) => (
          <Row
            key={row.shift.id}
            row={row}
            locale={user.locale}
            zone={point.timeZone}
            pointId={pointId}
            back={back}
          />
        ))}
      </ul>
    </>
  )
}
