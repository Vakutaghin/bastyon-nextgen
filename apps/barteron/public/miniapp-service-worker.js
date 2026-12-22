// A controlled page tunnels every external resource through its own host.
// The SDK bootstrap runs before the page has a host message listener.
/** Statuses a Response may not have a body with. */
const NO_BODY = [101, 103, 204, 205, 304]
const TIMEOUT_MS = 30000

const pendingRequests = new Map()

addEventListener('install', () => {
  skipWaiting()
})

addEventListener('activate', () => {
  clients.claim()
})

addEventListener('message', (event) => {
  const message = event.data
  if (message?.type === 'MARKET_TUNNEL_CHECK') {
    event.ports[0]?.postMessage('MARKET_TUNNEL_V2')
    return
  }
  if (!message || message.type !== 'FETCH_RESPONSE') return
  const request = pendingRequests.get(message.requestId)
  if (!request) return
  // Only the window the request went to answers it.
  if (request.clientId && (!event.source || event.source.id !== request.clientId)) return
  pendingRequests.delete(message.requestId)
  clearTimeout(request.timer)
  if (!message.success) {
    request.reject(new Error(message.error))
    return
  }
  try {
    const data = message.data
    const body = NO_BODY.includes(data.status) ? null : new Uint8Array(data.body || [])
    request.resolve(
      new Response(body, {
        status: data.status,
        statusText: data.statusText,
        headers: data.headers,
      })
    )
  } catch (error) {
    request.reject(error)
  }
})

addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)

  if (url.origin === location.origin || !['http:', 'https:'].includes(url.protocol)) return
  if (
    event.request.destination === 'script' &&
    [
      'https://bastyon.com/js/lib/apps/sdk.js',
      'https://test.pocketnet.app/js/lib/apps/sdk.js',
    ].includes(url.href)
  )
    return

  event.respondWith(handleRequest(event.request, event.clientId))
})

function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return `req_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
}

async function handleRequest(request, clientId) {
  const requestId = newRequestId()

  const body =
    request.method !== 'GET' && request.method !== 'HEAD'
      ? Array.from(new Uint8Array(await request.arrayBuffer()))
      : null

  const message = {
    type: 'FETCH_REQUEST',
    requestId,
    request: {
      url: request.url,
      method: request.method,
      headers: Object.fromEntries(request.headers.entries()),
      body,
    },
  }

  const target = clientId ? await clients.get(clientId) : null
  if (!target) throw new Error('No windows available')

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingRequests.delete(requestId)
      reject(new Error('Timeout'))
    }, TIMEOUT_MS)
    pendingRequests.set(requestId, { resolve, reject, timer, clientId: target.id })
    target.postMessage(message)
  })
}
