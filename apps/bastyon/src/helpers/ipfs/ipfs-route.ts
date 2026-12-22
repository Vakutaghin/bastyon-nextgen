import { getActivePinia } from 'pinia'
import { routeUnknownWithoutStore } from '@/helpers/tor/tor-gate'
import { checkRoute, routeSignal } from '@/helpers/tor/route-lifetime'
import { useTorStore } from '@/stores/tor-store'

/** Kubo, Helia и delegated routing не поддерживают маршрут Tor приложения. */
export function ipfsBlocked(): boolean {
  if (!getActivePinia()) return routeUnknownWithoutStore()
  return useTorStore().wantsTor
}

export function requireIpfsRoute(route = routeSignal()): void {
  checkRoute(route)
  if (ipfsBlocked()) throw new DOMException('IPFS unavailable with Tor', 'AbortError')
}
