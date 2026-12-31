import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStorageStore } from '@/stores/storage-store'
import { useTorStore } from '@/stores/tor-store'
import type { DialogOptions } from '@/services/dialog-types'
export function useTorModuleSection(ask: (options: DialogOptions) => void) {
  const { t } = useI18n()
  const tor = useTorStore()
  const storage = useStorageStore()
  const error = ref('')

  onMounted(() => {
    void tor.refreshInstalled()
  })

  const statusLabel = computed<string>(() => {
    if (!tor.installed) return t('settings.modules.tor.notInstalled')
    return tor.isReady ? t('settings.modules.tor.connected') : t('settings.modules.tor.installed')
  })

  const importing = ref(false)
  async function onImport() {
    if (importing.value) return
    error.value = ''
    importing.value = true
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      if (await invoke<boolean>('tor_import_bundle')) {
        await tor.refreshInstalled()
        await storage.refresh()
      }
    } catch {
      error.value = t('settings.modules.tor.importFailed')
    } finally {
      importing.value = false
    }
  }

  function onRemove(): void {
    ask({
      title: t('settings.modules.tor.removeConfirmTitle'),
      content: t('settings.modules.tor.removeConfirmText'),
      okText: t('settings.modules.tor.remove'),
      danger: true,
      cancelText: t('common.cancel'),
      onOk: async () => {
        error.value = ''
        if (!(await tor.uninstall())) error.value = t('settings.modules.tor.removeFailed')
        await storage.refresh()
      },
    })
  }
  return { t, tor, error, statusLabel, onRemove, importing, onImport }
}
