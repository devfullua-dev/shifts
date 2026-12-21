'use client'

import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import type { ReactNode } from 'react'

interface Props {
  locale: string
  messages: AbstractIntlMessages
  children: ReactNode
}

/** The client provider, which needs no plugin: locale and messages are passed in. */
export function Intl({ locale, messages, children }: Props) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Europe/Kyiv">
      {children}
    </NextIntlClientProvider>
  )
}
