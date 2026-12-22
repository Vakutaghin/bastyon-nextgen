import { useI18n } from 'vue-i18n'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { computed, ref } from 'vue'
import { formatDuration } from '@/services/media/media-post'
import { userName } from '@/services/user-names'
import type { OfflineItem } from '@/services/offline-video/types'
import { AUTO_KEEP_MS } from '@/services/offline-video/offline-auto'
import { offlineStatusText } from './offline-status'
import { useOfflineFile } from './use-offline-file'
import { useSaveOfflineFile } from './use-save-offline-file'
export function useDownloadCard(props: { item: OfflineItem }) {
  const { t, locale } = useI18n()
  const store = useOfflineVideosStore()
  const { saving, save } = useSaveOfflineFile()
  const thumb = useOfflineFile(() => props.item, 'thumb.jpg')
  const thumbFailed = ref(false)

  const done = computed(() => props.item.state.status === 'done')
  const active = computed(
    () => props.item.state.status === 'downloading' || props.item.state.status === 'queued'
  )
  const progress = computed(() => store.progress.get(props.item.id))
  const received = computed(() => progress.value?.received ?? props.item.state.received)
  const total = computed(
    () => progress.value?.total || props.item.state.total || props.item.meta.size || 0
  )
  const showProgress = computed(() => !done.value && props.item.state.status !== 'failed')
  const durationText = computed(() => formatDuration(props.item.meta.duration))
  const authorName = computed(() =>
    userName(props.item.meta.author.address, props.item.meta.author.name)
  )
  const statusText = computed(() => offlineStatusText(t, locale.value, props.item, progress.value))
  /** Скачано само: сколько дней осталось до удаления (не меньше одного); 0 — оставлено. */
  const autoDaysLeft = computed(() => {
    const auto = props.item.meta.auto
    if (!auto) return 0
    const left = auto + AUTO_KEEP_MS - Date.now()
    return Math.max(1, Math.ceil(left / (24 * 60 * 60 * 1000)))
  })
  const statusClass = computed(() => {
    if (props.item.state.status === 'failed') return 'error'
    if (props.item.state.status === 'paused' && props.item.state.error) return 'warn'
    return ''
  })

  return {
    t,
    store,
    saving,
    save,
    thumb,
    thumbFailed,
    done,
    active,
    received,
    total,
    showProgress,
    durationText,
    authorName,
    statusText,
    autoDaysLeft,
    statusClass,
  }
}
