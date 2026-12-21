import { apiRoutes, idSchema, monthSchema } from '@shifts/contracts'
import { download } from '@/api'
import { sessionToken } from '@/session'

/** Passes the streamed file of the API through; the API checks that an accountant asks. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ point: string; month: string }> },
): Promise<Response> {
  const raw = await params
  const pointId = idSchema.safeParse(raw.point)
  const month = monthSchema.safeParse(raw.month)
  if (!pointId.success || !month.success) return new Response(null, { status: 404 })
  return download(
    apiRoutes.exportPeriod,
    { params: { pointId: pointId.data, month: month.data } },
    `payroll-${month.data}.csv`,
    await sessionToken(),
  )
}
