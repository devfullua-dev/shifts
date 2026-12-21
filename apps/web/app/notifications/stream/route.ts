import { apiRoutes, idSchema } from '@shifts/contracts'
import { callApi } from '@/api'
import { noticeOf } from '@/notification-text'
import { currentUser, sessionToken } from '@/session'

const pollMs = 5000

/** Server-sent events: asks the API only for what is newer than the last notification sent. */
export async function GET(request: Request): Promise<Response> {
  const user = await currentUser()
  if (!user) return new Response(null, { status: 401 })
  const token = await sessionToken()
  const asked = request.headers.get('last-event-id') ?? new URL(request.url).searchParams.get('after')
  let after = idSchema.safeParse(asked).data
  const encoder = new TextEncoder()
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const close = () => {
        if (closed) return
        closed = true
        clearTimeout(timer)
        controller.close()
      }
      const poll = async () => {
        const answer = await callApi(
          apiRoutes.listNotifications,
          { query: after ? { after } : {} },
          { token },
        )
        if (closed) return
        // The browser reconnects by itself; a lost session then ends with 401.
        if (!answer.ok) return close()
        for (const item of answer.data.notifications.toReversed()) {
          after = item.id
          const data = JSON.stringify(noticeOf(item, user))
          controller.enqueue(encoder.encode(`id: ${item.id}\ndata: ${data}\n\n`))
        }
        controller.enqueue(encoder.encode(': alive\n\n'))
        timer = setTimeout(() => void poll(), pollMs)
      }
      request.signal.addEventListener('abort', close)
      void poll()
    },
    cancel() {
      closed = true
      clearTimeout(timer)
    },
  })
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    },
  })
}
