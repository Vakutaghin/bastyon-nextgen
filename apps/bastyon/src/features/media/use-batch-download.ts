import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import {
  offlineSourcesFromPost,
  useOfflineDownload,
  type OfflinePostLike,
} from '@/features/media/use-offline-download'

export interface BatchDownloadProps {
  posts: readonly OfflinePostLike[]
  resolve?: () => Promise<readonly OfflinePostLike[]>
  complete?: boolean
}
export function useBatchDownload(props: BatchDownloadProps) {
  const { t } = useI18n()
  const store = useOfflineVideosStore()
  const { batchProgress, downloadAll } = useOfflineDownload()

  onMounted(() => void store.hydrate())

  // У аудиокниги — каждая запись.
  const media = computed(() => props.posts.flatMap(offlineSourcesFromPost))
  const mine = computed(() => media.value.map((source) => store.mineFor(source.peertubeUrl)))
  const allMine = computed(() => props.complete !== false && mine.value.every((item) => !!item))
  const allDone = computed(
    () => allMine.value && mine.value.every((item) => item?.state.status === 'done')
  )

  function onClick(): void {
    downloadAll(props.resolve ?? (() => Promise.resolve(props.posts)))
  }

  const label = computed(() => {
    const progress = batchProgress.value
    if (progress)
      return progress.total
        ? t('offlineVideo.batchPreparing', { done: progress.done, total: progress.total })
        : t('offlineVideo.downloadAll')
    if (allDone.value) return t('offlineVideo.allDownloaded')
    if (allMine.value) return t('offlineVideo.allQueued')
    return t('offlineVideo.downloadAll')
  })
  return { store, media, allMine, batchProgress, label, onClick }
}
