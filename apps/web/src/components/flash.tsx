import { problemCodes, violationCodeSchema } from '@shifts/contracts'
import { getT } from '../i18n'
import { isFormName } from '../forms'

export type Search = Promise<Record<string, string | string[] | undefined>>

/** The outcome of a change that redirected back to the page; unknown values show nothing. */
export async function Flash({ search }: { search: Search }) {
  const { done, error, v } = await search
  const t = await getT()
  const code = problemCodes.find((item) => item === error)
  const violations = violationCodeSchema.options.filter(
    (item) => typeof v === 'string' && v.split(',').includes(item),
  )
  if (code) {
    return (
      <div role="alert" className="error">
        <p>{t(`problem.${code}`)}</p>
        {violations.length > 0 && (
          <ul>
            {violations.map((item) => (
              <li key={item}>{t(`violation.${item}`)}</li>
            ))}
          </ul>
        )}
      </div>
    )
  }
  if (!isFormName(done)) return null
  return (
    <p role="status" className="done">
      {t('form.saved')}
    </p>
  )
}
