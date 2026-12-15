import { onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { useCompressionModuleStore } from '@/stores/compression-module-store'
import { useIpfsStore } from '@/stores/ipfs-store'
import { useMeshModuleStore } from '@/stores/mesh-module-store'
import { useStorageStore } from '@/stores/storage-store'
import { useTorStore } from '@/stores/tor-store'
import { useVoiceInputStore } from '@/stores/voice-input-store'
export function useModulesTab() {
  const { t } = useI18n()
  const storage = useStorageStore()
  const ipfs = useIpfsStore()
  const tor = useTorStore()
  const voice = useVoiceInputStore()
  const compression = useCompressionModuleStore()
  const mesh = useMeshModuleStore()

  onMounted(() => {
    void storage.refresh()
  })

  // Модуль скачали или удалили — размеры на диске уже другие.
  watch(
    () => [
      ipfs.installed,
      tor.installed,
      voice.installedModels.length,
      compression.installed,
      mesh.installed,
    ],
    () => void storage.refresh()
  )
  return { t, storage, formatFileSize }
}
