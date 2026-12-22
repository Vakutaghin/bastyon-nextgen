import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { useMeshModuleStore } from '@/stores/mesh-module-store'
import type { DialogOptions } from '@/services/dialog-types'
export function useMeshModuleSection(
  props: { page?: boolean },
  ask: (options: DialogOptions) => void
) {
  const { t } = useI18n()
  const store = useMeshModuleStore()

  onMounted(() => {
    if (store.required) void store.refresh()
  })

  const visible = computed<boolean>(() => {
    if (!store.required || !store.loaded) return false
    if (!props.page) return true
    return store.installing || !store.installed || (store.supported && !store.current)
  })

  const statusLabel = computed<string>(() => {
    if (!store.installed) {
      return store.supported ? t('mesh.module.statusNone') : t('mesh.module.unsupported')
    }
    return store.current ? t('mesh.module.statusInstalled') : t('mesh.module.statusOutdated')
  })

  function onRemove(): void {
    ask({
      title: t('mesh.module.removeTitle'),
      content: t('mesh.module.removeContent'),
      okText: t('mesh.module.remove'),
      danger: true,
      cancelText: t('common.cancel'),
      onOk: () => store.remove(),
    })
  }
  return { t, store, visible, statusLabel, onRemove, formatFileSize }
}
