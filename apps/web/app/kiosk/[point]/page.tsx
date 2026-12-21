import { idSchema } from '@shifts/contracts'
import { notFound } from 'next/navigation'
import { Field } from '@/components/field'
import { Form } from '@/components/form'
import { getT } from '@/i18n'

export default async function Kiosk({ params }: { params: Promise<{ point: string }> }) {
  const point = idSchema.safeParse((await params).point)
  if (!point.success) notFound()
  const t = await getT()
  return (
    <div className="kiosk">
      <h1>{t('kiosk.title')}</h1>
      <Form
        target={{
          form: 'kioskPunch',
          params: { pointId: point.data },
          topics: ['timesheet', 'payroll', 'shifts'],
          points: [point.data],
        }}
        idempotent
      >
        <Field
          name="pin"
          label={t('kiosk.pin')}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
        />
        <button type="submit" name="punch" value="in">
          {t('kiosk.in')}
        </button>
        <button type="submit" name="punch" value="out">
          {t('kiosk.out')}
        </button>
      </Form>
    </div>
  )
}
