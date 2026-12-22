import type { BarteronHost } from '@nextgen/barteron/contracts'

// Older sdk.js has a private action() and no open.wallet. Only a host
// advertising the action and its exact origin receives this navigation.
export function attachWallet(sdk: BarteronHost, origin?: string) {
  if (!origin || sdk.open.wallet || window.parent === window || !/^https?:\/\//.test(origin)) return
  try {
    if (new URL(origin).origin !== origin) return
  } catch {
    return
  }
  sdk.open.wallet = (section) =>
    new Promise<void>((resolve, reject) => {
      const id = 'wallet-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
      const parent = window.parent
      const finish = (failed: boolean) => {
        clearTimeout(timer)
        window.removeEventListener('message', receive)
        if (failed) reject(new Error('wallet_unavailable'))
        else resolve()
      }
      const receive = (event: MessageEvent) => {
        if (event.source === parent && event.origin === origin && event.data?.response === id)
          finish(!!event.data.error)
      }
      const timer = setTimeout(() => finish(true), 5000)
      window.addEventListener('message', receive)
      parent.postMessage({ id, action: 'open.wallet', data: { section } }, origin)
    })
}
