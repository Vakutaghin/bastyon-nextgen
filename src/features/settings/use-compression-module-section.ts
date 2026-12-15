import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { isTauri } from '@/helpers/common/runtime-environment'
import { useCompressionModuleStore } from '@/stores/compression-module-store'
import type { DialogOptions } from '@/services/dialog-types'
export function useCompressionModuleSection(ask: (options: DialogOptions) => void) {
  const { t } = useI18n()
  const store = useCompressionModuleStore()
  const desktop = isTauri()

  onMounted(() => {
    if (desktop) void store.refresh()
  })

  const statusLabel = computed<string>(() => {
    if (store.installed) return t('videoStudio.module.statusInstalled')
    if (store.available) return t('videoStudio.module.statusSystem')
    if (!store.supported) return t('videoStudio.module.unsupported')
    return t('videoStudio.module.statusNone')
  })

  function onRemove(): void {
    ask({
      title: t('videoStudio.module.removeTitle'),
      content: t('videoStudio.module.removeContent'),
      okText: t('videoStudio.module.remove'),
      danger: true,
      cancelText: t('common.cancel'),
      onOk: () => store.remove(),
    })
  }
  return { t, store, desktop, statusLabel, onRemove, formatFileSize }
}
