import { computed, toRef, ref, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlayablePosts } from './use-playable-posts'
import { appToast } from '@/services/toast/app-toast'
import { useLibraryList } from '@/composables/use-library-list'
import { useMediaLibrary } from '@/composables/use-media-library'
import { usePlayback } from '@/composables/use-playback'
import {
  FAVORITES,
  WATCH_LATER,
  isPlaylistId,
  type LibraryKind,
} from '@/services/media-library/media-library-doc'
import { toQueueItems } from '@/services/media/media-post'
export function useLibraryView(props: { listId: string; kind: LibraryKind }) {
  const { t } = useI18n()
  const { library } = useMediaLibrary()
  const { queue, playAll } = usePlayback()
  const {
    ids,
    posts: raw,
    info,
    loading,
    error,
    hasMore,
    filtered,
    loadMore,
    retry,
    all: resolve,
  } = useLibraryList(toRef(props, 'listId'), toRef(props, 'kind'))

  const allowed = usePlayablePosts()
  const posts = computed(() => (props.kind === 'posts' ? raw.value : allowed(raw.value)))
  async function all() {
    return allowed(await resolve())
  }
  const listName = computed(() => {
    if (isPlaylistId(props.listId))
      return library.nameOf(props.listId) || t('library.untitledPlaylist')
    if (props.listId === FAVORITES) return t('library.favorites')
    if (props.listId === WATCH_LATER) return t('library.watchLater')
    return ''
  })

  /** Куда вернуться из плеера: «Избранное» и «Смотреть позже» — вкладки разделов. */
  const sourcePath = computed(() => {
    if (props.listId === FAVORITES && props.kind !== 'posts') return `/${props.kind}/favorites`
    if (props.listId === WATCH_LATER) return '/video/later'
    return `/library/${props.listId}`
  })

  const source = computed(() => ({ title: listName.value, path: sourcePath.value }))

  const emptyText = computed(() => {
    if (props.listId === FAVORITES) return t(`library.emptyFavorites.${props.kind}`)
    if (props.listId === WATCH_LATER) return t('library.emptyLater')
    return t(`library.emptyList.${props.kind}`)
  })

  const queueItems = computed(() =>
    allowed(raw.value).flatMap((p) => toQueueItems(p, info.value.get(p.videoUrl ?? '')))
  )

  const preparing = ref(false)
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })
  async function playAllFrom(shuffled: boolean) {
    if (preparing.value) return
    const owner = library.owner
    const path = source.value.path
    preparing.value = true
    try {
      const list = hasMore.value
        ? (await all()).flatMap((p) => toQueueItems(p, info.value.get(p.videoUrl ?? '')))
        : queueItems.value
      if (disposed || owner !== library.owner || path !== source.value.path || !list.length) return
      if (queue.shuffle !== shuffled) queue.toggleShuffle()
      playAll(list, shuffled ? Math.floor(Math.random() * list.length) : 0, source.value)
    } catch {
      if (!disposed) appToast.error({ message: t('media.loadFailed') })
    } finally {
      preparing.value = false
    }
  }
  return {
    ids,
    posts,
    info,
    loading,
    error,
    hasMore,
    filtered,
    loadMore,
    retry,
    all,
    source,
    emptyText,
    queueItems,
    preparing,
    playAllFrom,
  }
}
