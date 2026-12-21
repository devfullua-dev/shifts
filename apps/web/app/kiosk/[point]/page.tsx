import { apiRoutes, idSchema } from '@shifts/contracts'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Script from 'next/script'
import { Connection } from '@/components/connection'
import { Field } from '@/components/field'
import { Form } from '@/components/form'
import { callApi } from '@/api'
import { getT } from '@/i18n'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('kiosk.title') }
}

export default async function Kiosk({ params }: { params: Promise<{ point: string }> }) {
  const point = idSchema.safeParse((await params).point)
  if (!point.success) notFound()
  const [place, t] = await Promise.all([
    callApi(apiRoutes.getKioskPoint, { params: { pointId: point.data } }),
    getT(),
  ])
  if (!place.ok && place.problem.code === 'not_found') notFound()
  return (
    <div className="kiosk">
      <h1>{t('kiosk.title')}</h1>
      {place.ok && <p>{place.data.name}</p>}
      <Connection notice={t('kiosk.offline')}>
        <Form
          target={{
            form: 'kioskPunch',
            params: { pointId: point.data },
            topics: ['timesheet', 'payroll', 'shifts'],
            points: [point.data],
            ...(place.ok ? { zone: place.data.timeZone } : {}),
          }}
          idempotent
        >
          <Field
            name="pin"
            label={t('kiosk.pin')}
            masked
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
          <button type="submit" name="punch" value="break">
            {t('kiosk.break')}
          </button>
        </Form>
      </Connection>
      <Script src="/register-sw.js" />
    </div>
  )
}
