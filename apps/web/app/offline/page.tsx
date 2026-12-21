import { getT } from '@/i18n'

export default async function Offline() {
  const t = await getT()
  return (
    <div className="kiosk">
      <h1>{t('kiosk.offline')}</h1>
      <p>{t('kiosk.offlineHint')}</p>
    </div>
  )
}
