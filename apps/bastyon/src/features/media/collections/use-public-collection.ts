import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { useListVisibility, type ConfirmListAction } from './use-list-visibility'
import { usePlayablePosts } from '../use-playable-posts'
import { useAuthStore } from '@/blockchain'
import { useMediaLibrary } from '@/composables/use-media-library'
import { usePlayback } from '@/composables/use-playback'
import { useDocumentTitle } from '@/composables/use-document-title'
import { useBlockedAuthors } from '@/composables/use-blocked-authors'
import { useCollectionEditorStore } from '@/stores/collection-editor-store'
import { draftOf, type CollectionView } from '@/stores/collections-store'
import { fetchMediaInfo, type MediaInfo } from '@/services/media/media-info'
import { formatDuration, mediaTypeOf, toQueueItems } from '@/services/media/media-post'
import { userName, userAvatar } from '@/services/user-names'
import { copyText } from '@/helpers/common/clipboard'
import { chatLinks, publicCollectionUrl } from '@/helpers/common/share-origin'
import { useShareToChat } from '@/composables/use-share-to-chat'
import type { AdaptedPost } from '@/types/adapted-post'
export function usePublicCollection(confirm: ConfirmListAction) {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const authStore = useAuthStore()
  const editor = useCollectionEditorStore()
  const { collections } = useMediaLibrary()
  const { queue, playAll } = usePlayback()
  const { filterBlocked } = useBlockedAuthors()

  const txid = computed(() => (typeof route.params.txid === 'string' ? route.params.txid : ''))
  const collection = ref<CollectionView | null>(null)
  const items = shallowRef<(AdaptedPost | null)[]>([])
  const info = shallowRef<Map<string, MediaInfo>>(new Map())
  const loading = ref(false)
  const failed = ref(false)
  const coverFailed = ref(false)
  const fallbackFailed = ref(false)
  let generation = 0

  async function load(): Promise<void> {
    const mine = ++generation
    loading.value = true
    failed.value = false
    coverFailed.value = false
    fallbackFailed.value = false
    try {
      const result = await collections.loadCollection(txid.value)
      if (mine !== generation) return
      collection.value = result?.collection ?? null
      items.value = result?.items ?? []
      const urls = items.value
        .filter((p): p is AdaptedPost => !!p && !!mediaTypeOf(p))
        .map((p) => p.videoUrl!)
      const fresh = await fetchMediaInfo(urls)
      if (mine === generation) info.value = fresh
    } catch {
      if (mine === generation) failed.value = true
    } finally {
      if (mine === generation) loading.value = false
    }
  }

  watch(
    txid,
    () => {
      collection.value = null
      items.value = []
      info.value = new Map()
      void load()
    },
    { immediate: true }
  )

  // Своя правка подтвердилась или ушла — показать свежее.
  watch(
    () => {
      const c = collections.ownCollection(txid.value)
      return c
        ? JSON.stringify([
            c.hash,
            c.caption,
            c.description,
            c.image,
            c.pending,
            c.failed,
            c.queued,
            c.contentIds,
          ])
        : ''
    },
    (now, before) => {
      if (now !== before) void load()
    }
  )

  const kind = computed(() => collection.value?.kind ?? 'posts')

  /** Своя обложка не загрузилась — превью первого элемента, потом значок. */
  const coverSrc = computed(() => {
    const c = collection.value
    if (!c) return null
    if (!coverFailed.value) return c.cover
    return !fallbackFailed.value && c.fallbackCover && c.fallbackCover !== c.cover
      ? c.fallbackCover
      : null
  })
  function onCoverError(): void {
    if (coverFailed.value) fallbackFailed.value = true
    coverFailed.value = true
  }
  const allowed = usePlayablePosts()
  const visible = computed(() => filterBlocked(items.value.filter((p): p is AdaptedPost => !!p)))
  const playable = computed(() => allowed(visible.value))
  const livePosts = computed(() => (kind.value === 'posts' ? visible.value : playable.value))
  const removedCount = computed(() => items.value.filter((p) => !p).length)
  const mediaItems = computed(() =>
    playable.value.flatMap((p) => toQueueItems(p, info.value.get(p.videoUrl ?? '')))
  )

  const isOwn = computed(
    () => !!collection.value && collection.value.address === authStore.getUserAddress
  )
  const authorName = computed(() => userName(collection.value?.address))
  const authorAvatar = computed(() => userAvatar(collection.value?.address) ?? undefined)
  const authorPath = computed(() => `/${collection.value?.address ?? ''}`)

  const stateLabel = computed(() => {
    const c = collection.value
    if (!c) return ''
    if (c.failed) return t('collections.notInBlock')
    if (c.pending === 'delete') return t('collections.deleting')
    if (c.pending || c.queued) return t('collections.publishing')
    return ''
  })

  const meta = computed(() => {
    const n = collection.value?.contentIds.length ?? 0
    const parts = [t(`collections.kindCount.${kind.value}`, { n }, n)]
    const total = mediaItems.value.reduce((sum, x) => sum + (x.duration ?? 0), 0)
    if (total > 0) parts.push(formatDuration(total))
    return parts.join(' · ')
  })

  const source = computed(() => ({
    title: collection.value?.caption || t('media.untitled'),
    path: `/collection/${txid.value}`,
  }))

  useDocumentTitle(() => collection.value?.caption || t('collections.titleFallback'))

  function play(shuffled: boolean): void {
    const list = mediaItems.value
    if (!list.length) return
    if (queue.shuffle !== shuffled) queue.toggleShuffle()
    playAll(list, shuffled ? Math.floor(Math.random() * list.length) : 0, source.value)
  }

  async function share(): Promise<void> {
    const ok = await copyText(publicCollectionUrl(txid.value))
    if (ok) appToast.success({ message: t('collections.linkCopied') })
  }

  const { canShareToChat, shareToChat } = useShareToChat()

  function sendToChat(): void {
    shareToChat({
      link: chatLinks.collection(txid.value),
      title: collection.value?.caption || t('media.untitled'),
    })
  }

  function edit(): void {
    if (!collection.value) return
    editor.open({ mode: 'edit', kind: kind.value, rootTxid: collection.value.txid })
  }

  const { makePrivate } = useListVisibility(confirm)

  /** Сделать личным: появится личный список, публичная уйдёт из сети — туда и переходим. */
  function toPrivate(): void {
    const c = collection.value
    if (c) makePrivate(c, (listId) => void router.push(`/library/${listId}`))
  }

  function confirmDelete(): void {
    const c = collection.value
    if (!c) return
    confirm({
      title: t('collections.deleteConfirmTitle'),
      content: t('collections.deleteConfirmText'),
      okText: t('collections.delete'),
      danger: true,
      cancelText: t('collections.cancel'),
      onOk: async () => {
        try {
          await collections.remove(c.txid, draftOf(c))
          appToast.success({ message: t('collections.deleteSent') })
          void router.push(`/${c.address}`)
        } catch (e) {
          appToast.error({ message: userErrorText(e, t('collections.sendFailed')) })
        }
      },
    })
  }

  async function dropRemoved(): Promise<void> {
    const c = collection.value
    if (!c) return
    const keep = c.contentIds.filter((id, i) => items.value[i] !== null || !id)
    try {
      await collections.edit(c.txid, draftOf(c, keep))
      appToast.success({ message: t('collections.saved') })
    } catch (e) {
      appToast.error({ message: userErrorText(e, t('collections.sendFailed')) })
    }
  }

  function dismissFailed(): void {
    if (collection.value) collections.dismissFailed(collection.value.txid)
    void load()
  }
  return {
    load,
    loading,
    collection,
    failed,
    kind,
    coverSrc,
    onCoverError,
    stateLabel,
    authorPath,
    authorName,
    authorAvatar,
    meta,
    mediaItems,
    play,
    livePosts,
    share,
    canShareToChat,
    sendToChat,
    isOwn,
    edit,
    toPrivate,
    confirmDelete,
    dismissFailed,
    removedCount,
    dropRemoved,
    info,
    source,
  }
}
