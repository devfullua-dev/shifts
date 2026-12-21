'use client'

import { useState, useSyncExternalStore } from 'react'
import type { Notice } from '../notification-text'
import { NoticeItem } from './notice-item'

const none: Notice[] = []

/** Notifications that arrive over server-sent events while the page is open. */
function liveStore(after: string | undefined) {
  let notices = none
  return {
    subscribe: (changed: () => void) => {
      const query = after ? `?after=${encodeURIComponent(after)}` : ''
      const source = new EventSource(`/notifications/stream${query}`)
      source.onmessage = (event: MessageEvent<string>) => {
        const notice = JSON.parse(event.data) as Notice
        if (notices.some((item) => item.id === notice.id)) return
        notices = [notice, ...notices]
        changed()
      }
      return () => source.close()
    },
    read: () => notices,
  }
}

/** Only an addition: without JavaScript the list of the server is complete on reload. */
export function LiveNotices({ after, label }: { after: string | undefined; label: string }) {
  const [store] = useState(() => liveStore(after))
  const notices = useSyncExternalStore(store.subscribe, store.read, () => none)
  return (
    <ul className="cards" aria-live="polite" aria-label={label}>
      {notices.map((notice) => (
        <NoticeItem key={notice.id} notice={notice} />
      ))}
    </ul>
  )
}
