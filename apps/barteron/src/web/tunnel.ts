import { createResourceFetch } from '@nextgen/barteron/resources'
import type { BarteronHost } from '@nextgen/barteron/contracts'

/** The fetch tunnel of the Bastyon hosts, `public/miniapp-service-worker.js`. */
export const TUNNEL_SCRIPT = '/miniapp-service-worker.js'

type Registrations = Pick<ServiceWorkerContainer, 'getRegistrations'>

/**
 * Outside services through the host while it routes traffic through Tor
 * (`appinfo.alttransport`; sdk.js registers the worker itself). With Tor off
 * a worker left from an earlier visit is removed: it would still send every
 * outside request to the host, and bastyon-nextgen refuses those not on the
 * app's `fetchHosts` with or without Tor (`core/fetch-tunnel.ts`). The page it
 * already controls stays so until the next start.
 */
export async function syncTunnel(
  sdk: BarteronHost,
  alttransport: boolean,
  container: Registrations | undefined = globalThis.navigator?.serviceWorker
): Promise<void> {
  if (alttransport) {
    await sdk.serviceWorker?.register().catch(() => null)
    return
  }
  const registrations = await container?.getRegistrations().catch(() => [])
  for (const registration of registrations ?? []) {
    const worker = registration.active ?? registration.waiting ?? registration.installing
    if (worker && new URL(worker.scriptURL).pathname === TUNNEL_SCRIPT) {
      await registration.unregister().catch(() => false)
    }
  }
}

// Registration alone does not mean this page is controlled. Older workers
// skipped Pocketnet media. Ask the current controller before using it.
function confirmTunnel(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), 1500)
    channel.port1.onmessage = (e) => finish(e.data === 'MARKET_TUNNEL_V2')
    try {
      worker.postMessage({ type: 'MARKET_TUNNEL_CHECK' }, [channel.port2])
    } catch {
      finish(false)
    }
  })
}

export function tunnelFetch(): typeof fetch {
  const checks = new WeakMap<ServiceWorker, Promise<boolean>>()
  return createResourceFetch(async (input, init) => {
    const sw = navigator.serviceWorker
    const worker = sw?.controller
    if (!worker || new URL(worker.scriptURL).pathname !== TUNNEL_SCRIPT)
      throw new Error('tunnel_unavailable')
    const ready = checks.get(worker) ?? confirmTunnel(worker)
    checks.set(worker, ready)
    if (!(await ready) || sw.controller !== worker || init?.signal?.aborted) {
      checks.delete(worker)
      throw new Error('tunnel_unavailable')
    }
    return fetch(input, init)
  })
}
