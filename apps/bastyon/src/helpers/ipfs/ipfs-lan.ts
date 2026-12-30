import { Capacitor, registerPlugin } from '@capacitor/core'
import { isPrivate } from '@libp2p/utils'
import { multiaddr, type Multiaddr } from '@multiformats/multiaddr'
import { WebSockets } from '@multiformats/multiaddr-matcher'
import { requireIpfsRoute } from './ipfs-route'

const lan = registerPlugin<{ discover(): Promise<{ addresses: string[] }> }>('IpfsLan')
const grants = new Set<Set<string>>()
const localAddress =
  /^\/ip4\/((?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)[\d.]+)\/udp\/(\d{4,5})\/webrtc-direct\/certhash\/uEi[\w-]{44}\/p2p\/[1-9A-HJ-NP-Za-km-z]{32,64}$/

// Mirror libp2p's browser defaults, except for an exact NSD-discovered endpoint.
// The exception includes the peer identity AND the DTLS certificate.
export function denyDialMultiaddr(addr: Multiaddr): boolean {
  if (WebSockets.matches(addr)) return true
  if (!isPrivate(addr)) return false
  for (const grant of grants) if (grant.has(addr.toString())) return false
  return true
}

export function lanGater() {
  const platform = Capacitor.getPlatform()
  return platform === 'android' || platform === 'ios' ? { denyDialMultiaddr } : undefined
}

export async function discoverLan(signal: AbortSignal, route: AbortSignal): Promise<Multiaddr[]> {
  if (!lanGater()) return []
  requireIpfsRoute(signal)
  requireIpfsRoute(route)
  const { addresses } = await lan.discover()
  requireIpfsRoute(signal)
  requireIpfsRoute(route)
  const allow = new Set<string>()
  const peers: Multiaddr[] = []
  for (const raw of addresses.slice(0, 4)) {
    const match = localAddress.exec(raw)
    if (!match || Number(match[2]) < 1024 || Number(match[2]) > 65535 || allow.has(raw)) continue
    try {
      const addr = multiaddr(raw)
      if (addr.toString() !== raw || !isPrivate(addr)) continue
      allow.add(raw)
      peers.push(addr)
    } catch {
      /* Ignore malformed DNS-SD records. */
    }
  }
  if (allow.size) {
    grants.add(allow)
    const revoke = () => {
      grants.delete(allow)
      signal.removeEventListener('abort', revoke)
      route.removeEventListener('abort', revoke)
      clearTimeout(timer)
    }
    const timer = setTimeout(revoke, 30_000)
    signal.addEventListener('abort', revoke, { once: true })
    route.addEventListener('abort', revoke, { once: true })
  }
  return peers
}
