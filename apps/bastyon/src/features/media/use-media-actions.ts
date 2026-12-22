import { requireAuth } from '@/composables/use-auth-gate'
import { useMediaLibrary } from '@/composables/use-media-library'
import { useAddToListStore } from '@/stores/add-to-list-store'
import { canDownloadPost } from '@/services/offline-video/offline-source'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { offlineSourcesFromPost, useOfflineDownload } from '@/features/media/use-offline-download'
import { FAVORITES, WATCH_LATER } from '@/services/media-library/media-library-doc'
import { appToast } from '@/services/toast/app-toast'
import { useShareToChat } from '@/composables/use-share-to-chat'
import { copyText } from '@/helpers/common/clipboard'
import { chatLinks, publicPostUrl } from '@/helpers/common/share-origin'
import { mediaTitle, mediaTypeOf, postId, toQueueItems } from '@/services/media/media-post'
import { cachedMediaInfo } from '@/services/media/media-info'
import type { AdaptedPost } from '@/types/adapted-post'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlayback } from '@/composables/use-playback'

export type MediaAction =
  | typeof FAVORITES
  | typeof WATCH_LATER
  | 'next'
  | 'end'
  | 'add'
  | 'offline'
  | 'offline-remove'
  | 'chat'
  | 'copy-link'
interface Item {
  key: MediaAction
  label: string
  active?: boolean
}

export function useMediaActions(props: { post: AdaptedPost }) {
  const { t } = useI18n()
  const { library } = useMediaLibrary()
  const { queue, openCurrent } = usePlayback()
  const addToList = useAddToListStore()
  const offline = useOfflineVideosStore()
  const { download, downloadAll } = useOfflineDownload()

  const { canShareToChat, shareToChat } = useShareToChat()

  const type = computed(() => mediaTypeOf(props.post))
  const id = computed(() => postId(props.post))
  /** Что из поста уже скачано: у аудиокниги записей несколько. */
  const downloaded = computed(() =>
    offlineSourcesFromPost(props.post)
      .map((source) => offline.mineFor(source.peertubeUrl))
      .filter((item) => !!item)
  )

  function favoriteItem(): Item {
    return library.isFavorite(id.value)
      ? { key: FAVORITES, label: t('library.removeFromFavorites'), active: true }
      : { key: FAVORITES, label: t('library.addToFavorites') }
  }

  const items = computed(() => {
    const out: Item[] = []
    if (type.value === 'audio') {
      out.push(
        { key: 'next', label: t('media.playNext') },
        { key: 'end', label: t('media.addToQueue') },
        favoriteItem()
      )
    } else if (type.value === 'video') {
      out.push(
        library.has(WATCH_LATER, id.value)
          ? { key: WATCH_LATER, label: t('library.removeFromLater') }
          : { key: WATCH_LATER, label: t('library.addToLater') },
        favoriteItem(),
        { key: 'next', label: t('media.playNext') }
      )
    }
    out.push({ key: 'add', label: t('collections.addToEllipsis') })
    if (offline.available && type.value && canDownloadPost(props.post)) {
      out.push(
        downloaded.value.length
          ? { key: 'offline-remove', label: t('offlineVideo.remove') }
          : { key: 'offline', label: t('offlineVideo.download') }
      )
    }
    if (canShareToChat.value) {
      out.push({ key: 'chat', label: t('shareToChat.action') })
    }
    out.push({ key: 'copy-link', label: t('postCard.copyLink') })
    return out
  })

  function select(key: string | number): void {
    const k = items.value.find((item) => item.key === key)?.key
    if (!k) return
    if (k === 'chat') {
      shareToChat({ link: chatLinks.post(id.value), title: mediaTitle(props.post) })
      return
    }
    if (k === 'copy-link') {
      void copyLink()
      return
    }
    if (k === 'offline') {
      const sources = offlineSourcesFromPost(props.post)
      if (sources.length > 1) downloadAll(() => Promise.resolve([props.post]))
      else download(sources[0] ?? null)
      return
    }
    if (k === 'offline-remove') {
      for (const item of downloaded.value) void offline.remove(item.id)
      return
    }
    if (k === 'next' || k === 'end') {
      const empty = !queue.active
      queue.enqueueAll(toQueueItems(props.post, cachedMediaInfo(props.post.videoUrl ?? '')), k)
      if (empty) openCurrent()
      return
    }
    requireAuth(() => {
      if (k === 'add') {
        addToList.open({ postId: id.value, type: props.post.type, title: mediaTitle(props.post) })
        return
      }
      const on = k === FAVORITES ? !library.isFavorite(id.value) : !library.has(k, id.value)
      const done =
        k === FAVORITES ? library.setFavorite(id.value, on) : library.toggle(k, id.value, on)
      if (!done && on) appToast.warning({ message: t('library.full') })
    })
  }

  async function copyLink(): Promise<void> {
    const url = publicPostUrl(id.value)
    if (await copyText(url))
      appToast.success({ message: t('postCard.linkCopied'), description: url })
    else appToast.error({ message: t('postCard.shareFailed') })
  }
  return { type, items, select }
}
