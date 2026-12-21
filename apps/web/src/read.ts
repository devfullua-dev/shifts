import type { Me, Route } from '@shifts/contracts'
import { unstable_cache } from 'next/cache'
import { notFound, redirect } from 'next/navigation'
import { callApi, type CallInput, type DataOf } from './api'
import { timeWindow } from './clock'
import { sessionToken } from './session'
import type { Topic } from './tags'
import { tagsOf } from './tags'

/** Changes made by the worker or past the web become visible within this time. */
const freshSeconds = 30

class Refused extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

/**
 * Reads of a signed-in user, cached per user and tagged per point. The user was just checked
 * against the API, so an entry is only ever served to its own session.
 */
export async function read<R extends Route>(
  user: Me,
  route: R,
  input: CallInput,
  topics: Topic[],
): Promise<DataOf<R>> {
  const token = await sessionToken()
  const load = unstable_cache(
    async () => {
      const answer = await callApi(route, input, { token })
      if (!answer.ok) throw new Refused(answer.problem.code)
      return answer.data
    },
    [route.path, user.id, JSON.stringify(input), String(timeWindow(freshSeconds * 1000))],
    { tags: tagsOf(topics, user.points.map((point) => point.id)), revalidate: freshSeconds },
  )
  try {
    return await load()
  } catch (error) {
    if (error instanceof Refused && error.code === 'unauthenticated') redirect('/')
    if (error instanceof Refused && (error.code === 'not_found' || error.code === 'forbidden')) notFound()
    throw error
  }
}
