// @vitest-environment node
import { createServer, type Server } from 'node:http'
import { it, expect, vi } from 'vitest'
import { uploadContent } from './media-sender'
import { connectionState } from '@/helpers/api/direct-nodes/connection-state'
vi.mock('@/helpers/tor/tor-gate', () => ({ torRoute: async () => 'direct' }))
vi.mock('@/helpers/api/request-native', () => ({ isNativeMatrixRequest: () => false }))
vi.mock('@/helpers/api/request-tor', async (original) => ({
  ...(await original<typeof import('@/helpers/api/request-tor')>()),
  getTauriFetch: async () => null,
  isSameOriginUrl: () => false,
}))

async function listen(server: Server) {
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('test server missing')
  return 'http://127.0.0.1:' + address.port
}

it('does not forward a file on a 307 and records an HTTP refusal without credentials', async () => {
  let redirected = 0
  const other = createServer((_req, res) => {
    redirected++
    res.end()
  })
  const target = await listen(other)
  let status = 307
  const origin = createServer((req, res) => {
    req.resume()
    res.writeHead(status, { Location: target })
    res.end()
  })
  try {
    const base = await listen(origin)
    const client = { getHomeserverUrl: () => base, getAccessToken: () => 'fake-test-token' }
    const upload = () => uploadContent(client as never, new Blob(['fixture']))
    await expect(upload()).rejects.toThrow()
    expect(redirected).toBe(0)
    status = 413
    await expect(upload()).rejects.toThrow('HTTP 413')
    expect(connectionState.matrixMedia).toBe(413)
  } finally {
    origin.close()
    other.close()
  }
})
