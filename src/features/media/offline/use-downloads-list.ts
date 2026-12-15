import { useI18n } from 'vue-i18n'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { computed, onMounted } from 'vue'
import { useAuthStore } from '@/blockchain/store/auth-store'
import type { DialogOptions } from '@/services/dialog-types'
import { formatBytes } from '@/services/offline-video/format-bytes'
export function useDownloadsList(
  props: { kind: 'video' | 'audio' },
  confirm: (options: DialogOptions) => void
) {
  const { t, locale } = useI18n()
  const auth = useAuthStore()
  const store = useOfflineVideosStore()

  onMounted(() => void store.hydrate())

  const list = computed(() => store.mine.filter((i) => i.meta.kind === props.kind))
  const usedText = computed(() =>
    formatBytes(
      list.value.reduce(
        (sum, i) =>
          sum +
          (i.state.status === 'done'
            ? i.state.total
            : (store.progress.get(i.id)?.received ?? i.state.received)),
        0
      ),
      locale.value
    )
  )
  const emptyKey = computed(() =>
    props.kind === 'audio' ? 'offlineVideo.emptyAudio' : 'offlineVideo.emptyVideo'
  )

  function confirmRemoveAll(): void {
    const snapshot = list.value
    const owner = auth.getUserAddress
    confirm({
      title: t('offlineVideo.removeAllTitle'),
      content: t('offlineVideo.removeAllText'),
      okText: t('offlineVideo.removeAll'),
      danger: true,
      cancelText: t('offlineVideo.cancelAction'),
      onOk: async () => {
        for (const item of snapshot) {
          if (owner !== auth.getUserAddress) break
          await store.remove(item.id).catch(() => {})
        }
      },
    })
  }

  return { t, store, list, usedText, emptyKey, confirmRemoveAll }
}
