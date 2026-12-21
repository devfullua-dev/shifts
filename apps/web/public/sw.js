// The kiosk without a network only says so: punches are never stored or sent later,
// because their time is the time of the server.
const cacheName = 'shifts-offline-v1'
const offlinePage = '/offline'

async function prepare() {
  const cache = await globalThis.caches.open(cacheName)
  const response = await globalThis.fetch(offlinePage)
  const html = await response.clone().text()
  await cache.put(offlinePage, response)
  const styles = [...html.matchAll(/href="(\/_next\/static\/[^"]+\.css)"/g)].map((found) => found[1])
  await cache.addAll(styles)
}

async function answer(request) {
  try {
    return await globalThis.fetch(request)
  } catch (error) {
    const key = request.mode === 'navigate' ? offlinePage : request
    const stored = await globalThis.caches.match(key)
    if (stored) return stored
    throw error
  }
}

globalThis.addEventListener('install', (event) => event.waitUntil(prepare()))

globalThis.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method === 'GET') event.respondWith(answer(request))
})
