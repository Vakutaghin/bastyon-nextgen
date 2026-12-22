import { shallowRef } from 'vue'
import type { ConnectResult } from '@nextgen/barteron/contracts'
import type { DesktopAuth } from './standalone/auth'
import type { ConnectOptions } from './web/connect'

export const nativeDialog = shallowRef<DesktopAuth>()

export async function connect(options: ConnectOptions): Promise<ConnectResult> {
  if (import.meta.env.MODE === 'tauri' || import.meta.env.MODE === 'capacitor') {
    const { createStandaloneSdk } = await import('./standalone')
    const sdk = createStandaloneSdk((auth) => {
      nativeDialog.value = auth
    })
    await sdk.init()
    return { status: 'ready', mode: 'standalone', sdk, appinfo: await sdk.get.appinfo() }
  }

  const { connectWeb } = await import('./web/connect')
  return connectWeb(options)
}
