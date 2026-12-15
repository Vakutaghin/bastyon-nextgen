import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatBytes } from '@/services/offline-video/format-bytes'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { OFFLINE_SPARE_BYTES, useOfflineDownload } from '@/features/media/use-offline-download'
export function useOfflineQuality() {
  const { t, locale } = useI18n()
  const store = useOfflineVideosStore()
  const { begin, beginMany } = useOfflineDownload()
  const remember = ref(false)
  const starting = ref(false)

  const choice = computed(() => store.sheet)
  const batch = computed(() => store.batchSheet)
  watch([choice, batch], () => {
    remember.value = false
  })

  const title = computed(() => {
    const n = batch.value?.choices.length ?? 0
    return n ? t('offlineVideo.batchQualityTitle', { n }, n) : t('offlineVideo.qualityTitle')
  })

  const free = computed(() => (batch.value ? batch.value.free : (choice.value?.free ?? null)))

  const rows = computed(() => {
    const list = batch.value ? batch.value.rows : (choice.value?.qualities ?? [])
    return list.map(({ height, size }) => ({
      height,
      sizeText: size ? formatBytes(size, locale.value) : '',
      fits: free.value === null || !size || free.value >= size + OFFLINE_SPARE_BYTES,
    }))
  })

  const freeText = computed(() =>
    free.value === null ? '' : formatBytes(free.value, locale.value)
  )

  function close(): void {
    store.closeSheet()
    store.closeBatchSheet()
  }

  async function pick(height: number): Promise<void> {
    if (remember.value) store.setQualityPref(height)
    starting.value = true
    try {
      const b = batch.value
      const c = choice.value
      const quality = c?.qualities.find((q) => q.height === height)
      const ok = b ? await beginMany(b, height) : !!c && !!quality && (await begin(c, quality))
      if (ok) close()
    } finally {
      starting.value = false
    }
  }
  return { choice, batch, title, rows, starting, freeText, remember, close, pick }
}
