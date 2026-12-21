import { apiRoutes, weekStartSchema, type WeekView } from '@shifts/contracts'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Flash, type Search } from '@/components/flash'
import { Form } from '@/components/form'
import { NamedButton } from '@/components/named-button'
import { ShiftFields } from '@/components/shift-fields'
import { addDays, formatDay } from '@/dates'
import { formatMinutes } from '@/format'
import { getT } from '@/i18n'
import { requireManager } from '@/manager'
import { read } from '@/read'
import type { Topic } from '@/tags'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.week') }
}

interface Props {
  params: Promise<{ point: string; date: string }>
  searchParams: Search
}

export default async function Week({ params, searchParams }: Props) {
  const { point: pointId, date } = await params
  const monday = weekStartSchema.safeParse(date)
  if (!monday.success) notFound()
  const { user, point } = await requireManager(pointId)
  const [week, t] = await Promise.all([
    read(user, apiRoutes.getWeek, { params: { pointId, weekStart: date } }, ['shifts']),
    getT(),
  ])
  const back = `/manager/${pointId}/week/${date}`
  const change = {
    topics: ['shifts', 'timesheet'] satisfies Topic[],
    points: [pointId],
    zone: point.timeZone,
  }
  const inWeek = { params: { pointId, weekStart: date }, ...change }
  const days = [0, 1, 2, 3, 4, 5, 6].map((day) => addDays(date, day))
  const rows = [...week.employees, { id: null, name: t('week.free') }]
  const names = new Map(week.employees.map((person) => [person.id, person.name]))

  const cell = (shift: WeekView['shifts'][number]) => {
    const label = `shift-${shift.id}`
    const target = { params: { pointId, shiftId: shift.id }, ...change, back }
    return (
      <div key={shift.id} role="group" aria-labelledby={label}>
        <p id={label}>
          {formatDay(shift.date, user.locale)} {shift.startTime}–{shift.endTime},{' '}
          {t(`position.${shift.position}`)}, {shift.employee?.name ?? t('week.free')}
        </p>
        {shift.violations.length > 0 && (
          <ul className="error">
            {shift.violations.map((code) => (
              <li key={code}>{t(`violation.${code}`)}</li>
            ))}
          </ul>
        )}
        {shift.refusals.length > 0 && (
          <details>
            <summary>{t('week.refusals')}</summary>
            <ul>
              {shift.refusals.map((refusal) => (
                <li key={refusal.employeeId}>
                  {names.get(refusal.employeeId)}:{' '}
                  {refusal.codes.map((code) => t(`violation.${code}`)).join('; ')}
                </li>
              ))}
            </ul>
          </details>
        )}
        <details>
          <summary aria-describedby={label}>{t('week.edit')}</summary>
          <Form target={{ form: 'updateShift', ...target }}>
            <ShiftFields locale={user.locale} people={week.employees} date={date} shift={shift} />
            <NamedButton about={label}>{t('week.save')}</NamedButton>
          </Form>
          <Form target={{ form: 'deleteShift', ...target, refusalsThere: true }}>
            <NamedButton about={label}>{t('week.delete')}</NamedButton>
          </Form>
        </details>
      </div>
    )
  }

  return (
    <>
      <h1>
        {t('nav.week')}: {week.pointName}, {formatDay(date, user.locale)} –{' '}
        {formatDay(addDays(date, 6), user.locale)}
      </h1>
      <p>
        <Link href={`/manager/${pointId}/week/${addDays(date, -7)}`} prefetch={false}>
          {t('week.previous')}
        </Link>{' '}
        <Link href={`/manager/${pointId}/week/${addDays(date, 7)}`} prefetch={false}>
          {t('week.next')}
        </Link>
      </p>
      <Flash search={searchParams} />
      <p>{t(`week.status.${week.status}`)}</p>

      {week.status === 'draft' && (
        <div className="inline">
          <Form target={{ form: 'fillWeek', ...inWeek, back }} idempotent>
            <button type="submit">{t('week.fill')}</button>
          </Form>
          <Form target={{ form: 'publishWeek', ...inWeek, back }} idempotent>
            <button type="submit">{t('week.publish')}</button>
          </Form>
        </div>
      )}

      <div className="scroll">
        <table>
          <caption>{t('week.grid')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('week.employee')}</th>
              {days.map((day) => (
                <th key={day} scope="col">
                  {formatDay(day, user.locale)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id ?? 'free'}>
                <th scope="row">{row.name}</th>
                {days.map((day) => (
                  <td key={day}>
                    {week.shifts
                      .filter((shift) => shift.date === day)
                      .filter((shift) => (shift.employee?.id ?? null) === row.id)
                      .map(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>{t('week.add')}</h2>
      <Form target={{ form: 'createShift', ...inWeek, back }} idempotent className="inline">
        <ShiftFields locale={user.locale} people={week.employees} date={date} />
        <button type="submit">{t('week.add')}</button>
      </Form>

      <h2>{t('week.hours')}</h2>
      <ul className="cards">
        {week.employees.map((person) => (
          <li key={person.id} aria-labelledby={`person-${person.id}`}>
            <p id={`person-${person.id}`}>
              {person.name}: {formatMinutes(person.minutes)} /{' '}
              {formatMinutes(person.contractMinutes)}
              {person.overtimeConfirmed && `. ${t('week.overtimeConfirmed')}`}
            </p>
            <Form
              target={{ form: 'confirmOvertime', ...inWeek, back, refusalsThere: true }}
              className="inline"
            >
              <input type="hidden" name="employeeId" value={person.id} />
              <input type="hidden" name="confirmed" value={String(!person.overtimeConfirmed)} />
              <NamedButton about={`person-${person.id}`}>
                {t(person.overtimeConfirmed ? 'week.revokeOvertime' : 'week.confirmOvertime')}
              </NamedButton>
            </Form>
          </li>
        ))}
      </ul>

      <h2>{t('week.demand')}</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('week.date')}</th>
            <th scope="col">{t('week.time')}</th>
            <th scope="col">{t('week.position')}</th>
            <th scope="col">{t('week.covered')}</th>
          </tr>
        </thead>
        <tbody>
          {week.demand.map((need) => (
            <tr key={`${need.date}-${need.startTime}-${need.endTime}-${need.position}`}>
              <td>{formatDay(need.date, user.locale)}</td>
              <td>
                {need.startTime}–{need.endTime}
              </td>
              <td>{t(`position.${need.position}`)}</td>
              <td className={need.covered < need.required ? 'error' : undefined}>
                {need.covered} / {need.required}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
