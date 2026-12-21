import { redirect } from 'next/navigation'
import { todayIn } from '@/clock'
import { weekStartOf } from '@/dates'
import { requireManager } from '@/manager'

export default async function CurrentWeek({ params }: { params: Promise<{ point: string }> }) {
  const { point } = await requireManager((await params).point)
  redirect(`/manager/${point.id}/week/${weekStartOf(todayIn(point.timeZone))}`)
}
