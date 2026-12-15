import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { useAuthStore } from '@/blockchain'
import { useAddToListStore } from '@/stores/add-to-list-store'
import { useCollectionEditorStore } from '@/stores/collection-editor-store'
import { useMediaLibrary } from '@/composables/use-media-library'
import {
  COLLECTION_EDIT_LIMIT,
  COLLECTION_MAX_ITEMS,
} from '@/services/collections/collection-model'
import type { CollectionKind } from '@/services/collections/collection-model'
import type { CollectionView } from '@/stores/collections-store'
import type { LibraryKind } from '@/services/media-library/media-library-doc'
import { useEditsLeft } from './use-edits-left'
export const EDIT_LIMIT = COLLECTION_EDIT_LIMIT

export function useListPicker() {
  const { t } = useI18n()
  const store = useAddToListStore()
  const editor = useCollectionEditorStore()
  const authStore = useAuthStore()
  const { library, collections } = useMediaLibrary()

  const target = computed(() => store.target)
  const mediaKind = computed<'video' | 'audio' | null>(() =>
    target.value?.type === 'video' ? 'video' : target.value?.type === 'audio' ? 'audio' : null
  )
  /** Куда эту запись можно положить: списки её типа и списки публикаций. */
  const kinds = computed<CollectionKind[]>(() =>
    mediaKind.value ? [mediaKind.value, 'posts'] : ['posts']
  )

  const privateLists = computed(() => kinds.value.flatMap((k) => library.playlists(k)))

  const me = computed(() => authStore.getUserAddress || '')
  const loadingPublic = computed(
    () => collections.statusOf(me.value) === 'loading' && !publicLists.value.length
  )

  const publicLists = computed<CollectionView[]>(() => {
    if (!me.value) return []
    return collections
      .collectionsOf(me.value)
      .filter((c) => kinds.value.includes(c.kind) && c.pending !== 'delete' && !c.failed)
  })

  const { editsLeft, refresh: refreshEdits } = useEditsLeft(publicLists)

  watch(
    () => store.isOpen,
    (open) => {
      if (!open || !me.value) return
      void collections.loadAuthor(me.value).then(refreshEdits)
    },
    { immediate: true }
  )

  /** «12 видео», «5 треков», «3 публикации» — по подписи видно и что внутри, и сколько. */
  function subOf(kind: LibraryKind, n: number): string {
    return t(`collections.kindCount.${kind}`, { n }, n)
  }

  function toggleFavorite(): void {
    const id = target.value?.postId
    if (!id) return
    const on = !library.isFavorite(id)
    if (!library.setFavorite(id, on) && on) appToast.warning({ message: t('library.full') })
  }

  function toggleLibrary(listId: string): void {
    const id = target.value?.postId
    if (!id) return
    const on = !library.has(listId, id)
    if (!library.toggle(listId, id, on) && on) appToast.warning({ message: t('library.full') })
  }

  // --- Публичные ---

  const changing = ref(false)
  function canToggle(c: CollectionView): boolean {
    if (changing.value) return false
    const id = target.value?.postId ?? ''
    if (!c.contentIds.includes(id) && c.contentIds.length >= COLLECTION_MAX_ITEMS) return false
    const left = editsLeft.value[c.txid]
    return left === undefined || left > 0 || collections.busy(c.txid)
  }

  async function togglePublic(c: CollectionView): Promise<void> {
    const id = target.value?.postId
    if (!id || !canToggle(c) || changing.value) return
    const owner = me.value
    changing.value = true
    const on = !c.contentIds.includes(id)
    try {
      const result = await collections.toggleItem(c, id, on)
      if (me.value !== owner) return
      appToast.success({
        message:
          result === 'queued'
            ? t('collections.queued', { name: c.caption })
            : on
              ? t('collections.added', { name: c.caption })
              : t('collections.removed', { name: c.caption }),
      })
      void refreshEdits()
    } catch (e) {
      if (me.value === owner)
        appToast.error({ message: userErrorText(e, t('collections.sendFailed')) })
    } finally {
      changing.value = false
    }
  }

  function createNew(): void {
    openEditor(mediaKind.value ?? 'posts')
  }

  function openEditor(kind: CollectionKind, caption?: string, shared?: boolean): void {
    const id = target.value?.postId
    if (!id) return
    const available = kinds.value
    store.close()
    editor.open({
      mode: 'create',
      kind,
      kinds: available,
      ...(caption !== undefined
        ? { caption, visibility: shared ? ('public' as const) : ('private' as const) }
        : {}),
      initialIds: [id],
    })
  }
  return {
    store,
    target,
    library,
    mediaKind,
    privateLists,
    loadingPublic,
    publicLists,
    collections,
    editsLeft,
    subOf,
    toggleFavorite,
    toggleLibrary,
    canToggle,
    togglePublic,
    createNew,
    openEditor,
    kinds,
    changing,
  }
}
