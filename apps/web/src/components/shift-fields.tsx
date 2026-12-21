import { positionSchema, type Locale, type Person, type ShiftView } from '@shifts/contracts'
import { translator } from '../i18n'
import { Field } from './field'

interface Props {
  locale: Locale
  people: Person[]
  date: string
  shift?: ShiftView
}

export function ShiftFields({ locale, people, date, shift }: Props) {
  const t = translator(locale)
  return (
    <>
      <Field name="position" label={t('week.position')} defaultValue={shift?.position ?? 'barista'}>
        {positionSchema.options.map((position) => (
          <option key={position} value={position}>
            {t(`position.${position}`)}
          </option>
        ))}
      </Field>
      <Field name="date" label={t('week.date')} type="date" defaultValue={shift?.date ?? date} />
      <Field
        name="startTime"
        label={t('week.start')}
        type="time"
        defaultValue={shift?.startTime ?? '08:00'}
      />
      <Field
        name="endTime"
        label={t('week.end')}
        type="time"
        defaultValue={shift?.endTime ?? '16:00'}
      />
      <Field name="employeeId" label={t('week.employee')} defaultValue={shift?.employee?.id ?? ''}>
        <option value="">{t('week.free')}</option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
          </option>
        ))}
      </Field>
    </>
  )
}
