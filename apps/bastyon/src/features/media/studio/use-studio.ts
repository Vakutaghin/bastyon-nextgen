import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { useVideoUploadsStore } from '@/stores/video-uploads-store'
import { useOpenComposerWithVideo } from './use-open-composer-with-video'
import { useServerVideos, type ServerVideo } from './use-server-videos'

import {
  loadStudioView,
  saveStudioView,
  studioTotals,
  studioVideos,
  type StudioFilter,
  type StudioSort,
  type StudioView,
} from './studio-list'
import { formatCount } from '@/features/media/studio-format'
import type { DialogOptions } from '@/services/dialog-types'
import type { ListChanges } from './use-video-details'
import { fetchVideoPost } from './fetch-video-post'
import type { AdaptedPost } from '@/helpers/common/post-mapper'

export type DetailsTab = 'details' | 'stats'

export function useStudio(
  confirm: (options: DialogOptions) => void,
  read: (post: AdaptedPost) => void
) {
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })

  const { t } = useI18n()

  const uploads = useVideoUploadsStore()
  const openComposer = useOpenComposerWithVideo()
  const { videos, loading, loaded, failedHosts, signedIn, load, remove, patch, isPublishing } =
    useServerVideos()

  onMounted(() => void load())

  // Ролик загружен и обложка дошла до сервера, сменили название или обложку —
  // список перечитывается. Не раньше обложки: сервер удаляет миниатюру, которую
  // сделал сам, и в списке осталась бы она или пустое место.
  watch(
    () => uploads.serverChanges,
    () => void load()
  )

  watch(signedIn, (yes) => {
    if (yes) void load()
  })

  // ─── список ─────────────────────────────────────────────────────────────────

  const search = ref('')
  const filter = ref<StudioFilter>('all')
  const sort = ref<StudioSort>('newest')
  const view = ref<StudioView>(loadStudioView())

  function setView(next: StudioView): void {
    view.value = next
    saveStudioView(next)
  }

  const shown = computed(() =>
    studioVideos(videos.value, {
      search: search.value,
      filter: filter.value,
      sort: sort.value,
      isPublishing,
    })
  )

  function resetFilters(): void {
    search.value = ''
    filter.value = 'all'
  }

  const summary = computed(() => {
    const { count, views } = studioTotals(videos.value)
    return [
      t('mediaStudio.videosCount', { n: formatCount(count) }, count),
      t('mediaStudio.viewsCount', { n: formatCount(views) }, views),
    ].join(' · ')
  })

  const filterOptions = computed(() => [
    { value: 'all', label: t('mediaStudio.filterAll') },
    { value: 'posted', label: t('mediaStudio.filterPosted') },
    { value: 'unposted', label: t('mediaStudio.filterUnposted') },
  ])

  const sortOptions = computed(() => [
    { value: 'newest', label: t('mediaStudio.sortNewest') },
    { value: 'oldest', label: t('mediaStudio.sortOldest') },
    { value: 'views', label: t('mediaStudio.sortViews') },
    { value: 'name', label: t('mediaStudio.sortName') },
  ])

  // ─── окно ролика ────────────────────────────────────────────────────────────

  const detailsVideo = ref<ServerVideo | null>(null)
  const detailsTab = ref<DetailsTab>('details')
  /** Ролик в окне плеера — обложкой, пунктом «Смотреть» или из окна ролика. */
  const playingVideo = ref<ServerVideo | null>(null)
  /** Окно «Лимиты загрузки» — кнопкой рядом с «Загрузить». */
  const limitsOpen = ref(false)

  function openDetails(video: ServerVideo, tab: DetailsTab): void {
    detailsTab.value = tab
    detailsVideo.value = video
  }

  /** Сохранили в окне — список показывает новое сразу, без перезагрузки. */
  function onDetailsChanged(changes: ListChanges): void {
    const video = detailsVideo.value
    if (!video) return
    patch(video.pointer, changes)
    // Список могли обновить, пока окно открыто: тогда в окне прежний объект.
    Object.assign(video, changes)
  }

  function createPost(video: ServerVideo): void {
    // Окно поста — поверх; окно ролика закрываем, чтобы не оставалось под ним.
    detailsVideo.value = null
    openComposer({ pointer: video.pointer, title: video.name })
  }

  // ─── удаление ───────────────────────────────────────────────────────────────

  function confirmRemove(video: ServerVideo): void {
    const inPost = video.posted || isPublishing(video)
    confirm({
      title: t('mediaStudio.deleteTitle'),
      content: inPost ? t('mediaStudio.deletePosted') : t('mediaStudio.deleteUnposted'),
      okText: t('videoStudio.delete'),
      cancelText: t('videoStudio.cancel'),
      danger: true,
      okButtonProps: { danger: true },
      onOk: () => removeVideo(video),
    })
  }

  async function removeVideo(video: ServerVideo): Promise<void> {
    try {
      await remove(video)
      if (detailsVideo.value?.pointer === video.pointer) detailsVideo.value = null
      appToast.success({ message: t('videoStudio.deleted') })
    } catch {
      appToast.error({ message: t('videoStudio.deleteFailed') })
    }
  }

  /** Пост, который сейчас грузится для окна поста. */
  const openingTxid = ref<string | null>(null)

  async function openPost(txid: string): Promise<void> {
    if (openingTxid.value) return
    openingTxid.value = txid
    try {
      const post = await fetchVideoPost(txid)
      if (!post) throw new Error('post_not_found')
      // Окно ролика стоит выше обычных окон, и пост открывался под ним. Закрываем,
      // как при «Создать пост»: поднять пост нельзя — окна из поста (репост,
      // правка) открылись бы уже под ним.
      detailsVideo.value = null
      if (!disposed) read(post)
    } catch {
      if (!disposed) appToast.error({ message: t('videoStudio.openPostFailed') })
    } finally {
      openingTxid.value = null
    }
  }

  return {
    openingTxid,
    openPost,
    t,
    uploads,
    videos,
    loading,
    loaded,
    failedHosts,
    signedIn,
    load,
    isPublishing,
    search,
    filter,
    sort,
    view,
    setView,
    shown,
    resetFilters,
    summary,
    filterOptions,
    sortOptions,
    detailsVideo,
    detailsTab,
    playingVideo,
    limitsOpen,
    openDetails,
    onDetailsChanged,
    createPost,
    confirmRemove,
  }
}
