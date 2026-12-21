'use client'

import { useSyncExternalStore, type ReactNode } from 'react'

function subscribe(changed: () => void) {
  window.addEventListener('online', changed)
  window.addEventListener('offline', changed)
  return () => {
    window.removeEventListener('online', changed)
    window.removeEventListener('offline', changed)
  }
}

interface Props {
  notice: string
  children: ReactNode
}

/** Without a network the buttons are disabled: a punch cannot be kept for later. */
export function Connection({ notice, children }: Props) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  )
  return (
    <>
      {!online && (
        <p role="alert" className="error">
          {notice}
        </p>
      )}
      <fieldset disabled={!online}>{children}</fieldset>
    </>
  )
}
