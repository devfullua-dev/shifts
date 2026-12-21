import type { MetadataRoute } from 'next'
import { getT } from '@/i18n'

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getT()
  return {
    name: t('kiosk.title'),
    short_name: t('app.name'),
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#14532d',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  }
}
