'use client'

import { useTranslations } from 'next-intl'

export default function Failure() {
  const t = useTranslations('problem')
  return (
    <div role="alert" className="error">
      <h1>{t('unavailable')}</h1>
    </div>
  )
}
