import { apiRoutes } from '@shifts/contracts'
import type { Metadata } from 'next'
import { callApi } from '@/api'
import { LiveNotices } from '@/components/live-notices'
import { NoticeItem } from '@/components/notice-item'
import { getT } from '@/i18n'
import { noticeOf } from '@/notification-text'
import { requireUser, sessionToken } from '@/session'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('nav.notifications') }
}

/** Not cached: the worker adds notifications without the web knowing. */
export default async function Notifications() {
  const user = await requireUser()
  const [answer, t] = await Promise.all([
    callApi(apiRoutes.listNotifications, {}, { token: await sessionToken() }),
    getT(),
  ])
  const notices = answer.ok
    ? answer.data.notifications.map((item) => noticeOf(item, user))
    : undefined
  return (
    <>
      <h1>{t('nav.notifications')}</h1>
      {!notices && (
        <p role="alert" className="error">
          {t('problem.unavailable')}
        </p>
      )}
      {notices && <LiveNotices after={notices[0]?.id} label={t('notice.new')} />}
      {notices?.length === 0 && <p>{t('schedule.none')}</p>}
      <ul className="cards">
        {notices?.map((notice) => (
          <NoticeItem key={notice.id} notice={notice} />
        ))}
      </ul>
    </>
  )
}
