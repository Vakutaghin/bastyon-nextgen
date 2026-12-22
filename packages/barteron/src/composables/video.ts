import type { BarteronHost } from '../contracts'
import { i18n } from '../i18n'
import { showToast } from '../ui/toast'

export async function deleteUpload(host: BarteronHost | null, url: string) {
  try {
    if (!host) throw new Error('sdk_not_ready')
    await host.videos.remove({ url })
    return true
  } catch {
    showToast(i18n.global.t('system.videoKept'), { kind: 'error' })
    return false
  }
}
