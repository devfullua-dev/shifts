import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Form } from '@/components/form'
import { Intl } from '@/components/intl'
import { getT, messagesOf } from '@/i18n'
import { currentLocale, currentUser } from '@/session'
import './globals.css'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT()
  return { title: t('app.name') }
}

export default async function Layout({ children }: { children: ReactNode }) {
  const [locale, user, t] = await Promise.all([currentLocale(), currentUser(), getT()])
  const point = user?.points[0]?.id
  const links = {
    employee: [['/schedule', t('nav.schedule')]],
    manager: [
      [`/manager/${point}/week`, t('nav.week')],
      [`/manager/${point}/timesheet`, t('nav.timesheet')],
      [`/manager/${point}/requests`, t('nav.requests')],
      [`/manager/${point}/violations`, t('nav.violations')],
    ],
    accountant: [['/payroll', t('nav.payroll')]],
  }
  const other = locale === 'uk' ? 'pl' : 'uk'
  return (
    <html lang={locale}>
      <body>
        <Intl locale={locale} messages={messagesOf[locale]}>
          {user && (
            <header>
              <nav aria-label={t('nav.label')}>
                <ul>
                  {[...links[user.role], ['/notifications', t('nav.notifications')]].map(
                    ([href = '', text]) => (
                      <li key={href}>
                        <Link href={href} prefetch={false}>
                          {text}
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
              </nav>
              <span>{user.name}</span>
              <Form target={{ form: 'setLocale', points: [] }}>
                <input type="hidden" name="locale" value={other} />
                <button type="submit">{t(`language.${other}`)}</button>
              </Form>
              <Form target={{ form: 'signOut' }}>
                <button type="submit">{t('auth.signOut')}</button>
              </Form>
            </header>
          )}
          <main>{children}</main>
        </Intl>
      </body>
    </html>
  )
}
