'use server'

import { randomUUID } from 'node:crypto'
import { apiRoutes, sessionCookie, type ViolationCode } from '@shifts/contracts'
import { updateTag } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { callApi, type Answer } from '@/api'
import { enteredValues, emptyState, type FormState } from '@/form-state'
import { checkForm, forms, isFormName, type FormName } from '@/forms'
import { formatInstant } from '@/dates'
import { translator } from '@/i18n'
import { currentLocale, currentUser, homeOf, localeCookie, sessionToken } from '@/session'
import { tagsOf, type Topic } from '@/tags'

export interface Target {
  form: FormName
  params?: Record<string, string>
  /** What the change touches and at which points. */
  topics?: Topic[]
  points?: string[]
  /**
   * Where to show the outcome after a success. A list item may disappear with its form, so with
   * `refusalsThere` a refusal is shown on that page too.
   */
  back?: string
  refusalsThere?: boolean
  zone?: string
}

const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' } as const
const monthSeconds = 30 * 24 * 60 * 60

async function keepSession(name: FormName, answer: Answer<unknown>): Promise<void> {
  const jar = await cookies()
  if (name === 'signOut') jar.delete(sessionCookie)
  if (name !== 'signIn' || !answer.ok) return
  const prefix = `${sessionCookie}=`
  const token = answer.cookies
    .find((line) => line.startsWith(prefix))
    ?.slice(prefix.length)
    .split(';')[0]
  if (token) jar.set(sessionCookie, token, { ...cookieOptions, maxAge: monthSeconds })
}

const withQuery = (path: string, query: string): string =>
  `${path}${path.includes('?') ? '&' : '?'}${query}`

/** Where a successful form leads, if it does not stay. */
function nextPage(target: Target, answer: Answer<unknown>): string | undefined {
  if (target.form === 'signOut') return '/'
  if (target.form === 'signIn' && answer.ok) {
    return homeOf(answer.data as Parameters<typeof homeOf>[0])
  }
  return target.back ? withQuery(target.back, `done=${target.form}`) : undefined
}

async function doneText(target: Target, data: unknown): Promise<string | null> {
  if (target.form !== 'kioskPunch') return null
  const punch = data as { employeeName: string; punch: 'in' | 'out'; at: string }
  const locale = await currentLocale()
  return translator(locale)(`kiosk.done.${punch.punch}`, {
    name: punch.employeeName,
    time: formatInstant(punch.at, locale, target.zone ?? 'Europe/Kyiv'),
  })
}

/** Every change of the site goes through here; the API decides whether it is allowed. */
export async function runForm(
  target: Target,
  _previous: FormState,
  data: FormData,
): Promise<FormState> {
  if (!isFormName(target.form)) return { ...emptyState, refusal: { code: 'validation', violations: [] } }
  const spec = forms[target.form]
  const values = enteredValues(Object.keys(spec.fields), data)
  const checked = checkForm(target.form, data)
  if (!checked.ok) return { ...emptyState, invalid: checked.fields, values }
  const requestId = randomUUID()
  const key = data.get('idempotencyKey')
  const answer = await callApi(
    apiRoutes[spec.route],
    { params: target.params ?? {}, body: checked.body },
    { requestId, token: await sessionToken(), idempotencyKey: typeof key === 'string' ? key : undefined },
  )
  if (answer.ok || answer.problem.code !== 'unavailable') {
    for (const tag of tagsOf(target.topics ?? [], target.points ?? [])) updateTag(tag)
  }
  if (!answer.ok) {
    const { code, violations, fields } = answer.problem
    if (code === 'unauthenticated') redirect('/')
    const codes: ViolationCode[] = violations.map((violation) => violation.code)
    if (target.refusalsThere && target.back && code !== 'unavailable') {
      const list = [...new Set(codes)].join(',')
      redirect(withQuery(target.back, `error=${code}${list && `&v=${list}`}`))
    }
    const locale = await currentLocale()
    const zone = target.zone ?? 'Europe/Kyiv'
    return {
      ...emptyState,
      values,
      invalid: fields.map((field) => field.path.split('.')[1] ?? ''),
      refusal: {
        code,
        violations: violations.map((violation) => ({
          code: violation.code,
          shift: formatInstant(violation.startsAt, locale, zone),
        })),
      },
    }
  }
  await keepSession(target.form, answer)
  if (target.form === 'setLocale' || (target.form === 'signIn' && (await currentUser()) === null)) {
    const locale = (answer.data as { locale: string }).locale
    ;(await cookies()).set(localeCookie, locale, { ...cookieOptions, maxAge: monthSeconds })
  }
  const next = nextPage(target, answer)
  if (next) redirect(next)
  return { ...emptyState, done: await doneText(target, answer.data) }
}
