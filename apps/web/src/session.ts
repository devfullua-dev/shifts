import { apiRoutes, sessionCookie, type Locale, type Me, type Role } from '@shifts/contracts'
import { localeSchema } from '@shifts/contracts'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'
import { callApi } from './api'

export const localeCookie = 'shifts_locale'

export const sessionToken = async (): Promise<string | undefined> =>
  (await cookies()).get(sessionCookie)?.value

/** Never cached between requests: it is what says whose cached data may be shown. */
export const currentUser = cache(async (): Promise<Me | null> => {
  const token = await sessionToken()
  if (!token) return null
  const answer = await callApi(apiRoutes.me, {}, { token })
  if (answer.ok) return answer.data
  // Without the API nobody can be told apart: the sign-in page then says it is unreachable.
  if (['unauthenticated', 'unavailable'].includes(answer.problem.code)) return null
  throw new Error('The API did not say who is signed in')
})

export async function requireUser(role?: Role): Promise<Me> {
  const user = await currentUser()
  if (!user) redirect('/')
  if (role && user.role !== role) notFound()
  return user
}

export const currentLocale = cache(async (): Promise<Locale> => {
  const user = await currentUser()
  if (user) return user.locale
  const chosen = localeSchema.safeParse((await cookies()).get(localeCookie)?.value)
  return chosen.success ? chosen.data : 'uk'
})

export function homeOf(user: Me): string {
  if (user.role === 'accountant') return '/payroll'
  if (user.role === 'employee') return '/schedule'
  return user.points[0] ? `/manager/${user.points[0].id}/week` : '/notifications'
}
