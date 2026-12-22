import { useI18n } from 'vue-i18n'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { appToast } from '@/services/toast/app-toast'
import { useAuthStore } from '@/blockchain/store/auth-store'
import type { OfflineItem } from '@/services/offline-video/types'
import { offlineFraction, offlineStatusText } from './offline-status'
import { useSaveOfflineFile } from './use-save-offline-file'
export function useDownloadCenter() {
  /** Сколько последних показать в выпадашке; остальное — в «Скачанном». */
  const SHOWN = 8

  const { t, locale } = useI18n()
  const router = useRouter()
  const auth = useAuthStore()
  const store = useOfflineVideosStore()
  const { saving, save } = useSaveOfflineFile()
  const open = ref(false)

  const isActive = (item: OfflineItem): boolean =>
    item.state.status === 'downloading' || item.state.status === 'queued'

  const visible = computed<boolean>(
    () => auth.isUserAuthenticated && store.available && store.mine.length > 0
  )
  const active = computed<OfflineItem[]>(() => store.mine.filter(isActive))
  const activeCount = computed<number>(() => active.value.length)

  /** Сначала то, что качается или ждёт, потом недавно скачанное. */
  const shown = computed<OfflineItem[]>(() =>
    [...store.mine]
      .sort((a, b) => Number(b.state.status !== 'done') - Number(a.state.status !== 'done'))
      .slice(0, SHOWN)
  )

  const progressOf = (item: OfflineItem) => store.progress.get(item.id)
  const receivedOf = (item: OfflineItem): number =>
    progressOf(item)?.received ?? item.state.received ?? 0
  const totalOf = (item: OfflineItem): number =>
    progressOf(item)?.total || item.state.total || item.meta.size || 0

  const overall = computed<number | null>(() =>
    offlineFraction(
      active.value.reduce((sum, i) => sum + receivedOf(i), 0),
      active.value.reduce((sum, i) => sum + totalOf(i), 0)
    )
  )

  const statusOf = (item: OfflineItem): string =>
    offlineStatusText(t, locale.value, item, progressOf(item))

  const label = computed<string>(() =>
    activeCount.value
      ? t('offlineVideo.downloadsActive', { n: activeCount.value }, activeCount.value)
      : t('offlineVideo.downloadsTitle')
  )

  function play(item: OfflineItem): void {
    open.value = false
    store.openPlayer(item.id)
  }

  function openAll(): void {
    open.value = false
    void router.push(store.downloadsPath)
  }

  // Скачалось — сказать, даже если выпадашка закрыта: на телефоне об этом
  // говорит уведомление службы, на компьютере и в браузере — только мы.
  const seen = new Map<string, string>()
  watch(
    () => auth.getUserAddress,
    () => {
      seen.clear()
      open.value = false
    },
    { flush: 'sync' }
  )
  watch(visible, (show) => {
    if (!show) open.value = false
  })
  watch(
    () => store.mine.map((i) => [i.id, i.state.status, i.meta.title] as const),
    (list) => {
      const ids = new Set(list.map(([id]) => id))
      for (const id of seen.keys()) if (!ids.has(id)) seen.delete(id)
      for (const [id, status, title] of list) {
        const before = seen.get(id)
        if (before && before !== 'done' && status === 'done' && !open.value) {
          appToast.success({ message: t('offlineVideo.doneToast', { title: title || '' }) })
        }
        seen.set(id, status)
      }
    },
    { immediate: true }
  )

  return {
    t,
    store,
    saving,
    save,
    open,
    isActive,
    visible,
    activeCount,
    shown,
    receivedOf,
    totalOf,
    overall,
    statusOf,
    label,
    play,
    openAll,
  }
}
