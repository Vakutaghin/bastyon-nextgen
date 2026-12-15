import { useI18n } from 'vue-i18n'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { OfflineItem } from '@/services/offline-video/types'
import { offlineFraction, offlinePercent, offlineStatusText } from './offline-status'
import { useSaveOfflineFile } from './use-save-offline-file'
import {
  offlineSourcesFromPost,
  useOfflineDownload,
  type OfflinePostLike,
} from '@/features/media/use-offline-download'

export function useDownloadButton(props: { post: OfflinePostLike }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const store = useOfflineVideosStore()
  const { busy, download, batchProgress, downloadAll } = useOfflineDownload()
  const { save } = useSaveOfflineFile()
  const menuOpen = ref(false)

  /** Что скачивать: у аудиокниги — каждая запись. */
  const sources = computed(() => offlineSourcesFromPost(props.post))
  const many = computed(() => sources.value.length > 1)
  const preparing = computed(() => busy.value || !!batchProgress.value)
  const mine = computed(() => sources.value.map((source) => store.mineFor(source.peertubeUrl)))
  const doneCount = computed(() => mine.value.filter((it) => it?.state.status === 'done').length)
  /**
   * Чьё состояние на кнопке: у нескольких записей — первой недокачанной; пока
   * скачаны не все, предлагаем «Скачать» остальные.
   */
  const item = computed(() => {
    if (!many.value) return mine.value[0] ?? null
    if (mine.value.some((it) => !it)) return null
    return mine.value.find((it) => it?.state.status !== 'done') ?? mine.value[0] ?? null
  })

  function start(): void {
    if (many.value) downloadAll(() => Promise.resolve([props.post]))
    else download(sources.value[0] ?? null)
  }
  const progress = computed(() => (item.value ? store.progress.get(item.value.id) : undefined))
  const fraction = computed(() =>
    offlineFraction(
      progress.value?.received ?? item.value?.state.received ?? 0,
      progress.value?.total || item.value?.state.total || item.value?.meta.size || 0
    )
  )

  const statusText = computed(() =>
    item.value ? offlineStatusText(t, locale.value, item.value, progress.value) : ''
  )

  const label = computed<string>(() => {
    const it = item.value
    if (!it) return t('offlineVideo.download')
    switch (it.state.status) {
      case 'done':
        return t('offlineVideo.downloaded')
      case 'queued':
        return t('offlineVideo.queuedShort')
      case 'downloading': {
        if (many.value) return `${doneCount.value}/${mine.value.length}`
        const total = progress.value?.total || it.state.total || it.meta.size
        return offlinePercent(progress.value?.received ?? it.state.received, total) || '…'
      }
      case 'failed':
        return t('offlineVideo.retry')
      case 'paused':
        return t('offlineVideo.pausedShort')
    }
    return ''
  })

  interface MenuItem {
    key: string
    label: string
    icon: 'pause' | 'play' | 'retry' | 'save' | 'remove' | 'downloads'
    danger?: boolean
  }

  /** Пункты одной записи: пауза, просмотр, файл. */
  function itemActions(it: OfflineItem): MenuItem[] {
    switch (it.state.status) {
      case 'downloading':
      case 'queued':
        return [{ key: 'pause', label: t('offlineVideo.pause'), icon: 'pause' }]
      case 'paused':
        return [{ key: 'resume', label: t('offlineVideo.resume'), icon: 'play' }]
      case 'failed':
        return [{ key: 'resume', label: t('offlineVideo.retry'), icon: 'retry' }]
      case 'done':
        return [
          { key: 'play', label: t('offlineVideo.play'), icon: 'play' },
          { key: 'save', label: t('offlineVideo.saveFile'), icon: 'save' },
        ]
      default:
        return []
    }
  }

  const actions = computed<MenuItem[]>(() => {
    const it = item.value
    if (!it) return []
    return [
      // У аудиокниги они свои у каждой записи — на странице загрузок.
      ...(many.value ? [] : itemActions(it)),
      {
        key: 'downloads',
        label: t('offlineVideo.openDownloads'),
        icon: 'downloads',
      },
      {
        key: 'remove',
        label: it.state.status === 'done' ? t('offlineVideo.remove') : t('offlineVideo.cancel'),
        icon: 'remove',
        danger: true,
      },
    ]
  })

  /** У аудиокниги — все записи сразу. */
  function removeAll(): void {
    for (const one of mine.value) if (one) void store.remove(one.id)
  }

  function onMenu({ key }: { key: string | number }): void {
    menuOpen.value = false
    const it = item.value
    if (!it) return
    if (key === 'pause') void store.pause(it.id)
    else if (key === 'resume') void store.resume(it.id)
    else if (key === 'remove') removeAll()
    else if (key === 'play') store.openPlayer(it.id)
    else if (key === 'save') void save(it)
    else if (key === 'downloads') {
      void router.push(it.meta.kind === 'audio' ? '/audio/downloads' : '/video/downloads')
    }
  }

  return { t, item, preparing, menuOpen, start, fraction, statusText, label, actions, onMenu }
}
