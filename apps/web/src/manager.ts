import { notFound } from 'next/navigation'
import { requireUser } from './session'

/** The signed-in manager of the point of the address; the API checks it again on every call. */
export async function requireManager(pointId: string) {
  const user = await requireUser('manager')
  const point = user.points.find((item) => item.id === pointId)
  if (!point) notFound()
  return { user, point }
}
