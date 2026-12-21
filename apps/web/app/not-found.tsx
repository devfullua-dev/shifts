import { getT } from '@/i18n'

export default async function NotFound() {
  const t = await getT()
  return <h1>{t('problem.not_found')}</h1>
}
