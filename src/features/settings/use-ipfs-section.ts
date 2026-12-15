import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIpfsStore } from '@/stores/ipfs-store'
import { useStorageStore } from '@/stores/storage-store'
import type { DialogOptions } from '@/services/dialog-types'
export function useIpfsSection(ask: (options: DialogOptions) => void) {
  const { t } = useI18n()
  const ipfs = useIpfsStore()

  // На случай открытия настроек без смонтированной шапки — подтянем статус модуля.
  onMounted(() => {
    ipfs.hydrate().catch(() => {})
  })

  const storage = useStorageStore()

  const statusLabel = computed<string>(() => {
    if (ipfs.status === 'installing') return t('settings.ipfs.statusInstalling')
    if (!ipfs.installed) return t('settings.ipfs.notInstalled')
    return ipfs.status === 'running'
      ? t('settings.ipfs.statusRunning')
      : t('settings.ipfs.statusStopped')
  })

  /** Как кнопка в шапке: под Tor модуль недоступен (Kubo светил бы адрес). */
  async function onInstall(): Promise<void> {
    if (ipfs.torActive) {
      ipfs.showTorBlocked()
      return
    }
    await ipfs.enable()
    await storage.refresh()
  }

  function onUninstall(): void {
    ask({
      title: t('header.ipfsUninstallConfirmTitle'),
      content: t('header.ipfsUninstallConfirmContent'),
      okText: t('header.ipfsUninstallBtn'),
      danger: true,
      cancelText: t('common.cancel'),
      onOk: async () => {
        await ipfs.uninstall()
        await storage.refresh()
      },
    })
  }
  return { t, ipfs, statusLabel, onInstall, onUninstall }
}
