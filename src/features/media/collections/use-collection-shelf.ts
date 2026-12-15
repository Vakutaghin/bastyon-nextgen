import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { useListVisibility, type ConfirmListAction } from './use-list-visibility'
import { useAuthStore } from '@/blockchain'
import { useMediaLibrary } from '@/composables/use-media-library'
import { useDocumentTitle } from '@/composables/use-document-title'
import { useCollectionEditorStore } from '@/stores/collection-editor-store'
import { draftOf } from '@/stores/collections-store'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { copyText } from '@/helpers/common/clipboard'
import { chatLinks, publicCollectionUrl } from '@/helpers/common/share-origin'
import { useShareToChat } from '@/composables/use-share-to-chat'
import { WATCH_LATER } from '@/services/media-library/media-library-doc'
import {
  SHELF_KINDS,
  SHELF_VISIBILITIES,
  filterShelf,
  kindCounts,
  privateRows,
  publicRows,
  sortShelf,
  visibilityCounts,
  type ShelfAction,
  type ShelfKindFilter,
  type ShelfRow,
  type ShelfVisibilityFilter,
} from './collection-shelf'
const KIND_FILTERS: readonly ShelfKindFilter[] = ['all', ...SHELF_KINDS]
const VISIBILITY_FILTERS: readonly ShelfVisibilityFilter[] = ['all', ...SHELF_VISIBILITIES]
/** Поиск — когда строк больше, чем видно глазом. */
const SEARCH_FROM = 8

export function useCollectionShelf(confirm: ConfirmListAction, section?: 'video' | 'audio') {
  const { t } = useI18n()
  const { shareToChat } = useShareToChat()
  const authStore = useAuthStore()

  const editor = useCollectionEditorStore()
  const offline = useOfflineVideosStore()
  const { library, collections } = useMediaLibrary()
  const { makePublic, makePrivate } = useListVisibility(confirm)

  if (!section) useDocumentTitle(() => t('shelf.title'))

  const me = computed(() => authStore.getUserAddress || '')

  watch(
    me,
    (address) => {
      if (address) void collections.loadAuthor(address)
    },
    { immediate: true }
  )

  function reload(): void {
    if (me.value) void collections.loadAuthor(me.value, true)
  }

  const publicStatus = computed(() => (me.value ? collections.statusOf(me.value) : 'idle'))
  const publicReady = computed(
    () => publicStatus.value === 'ready' || publicStatus.value === 'error'
  )

  // ─── встроенные списки ──────────────────────────────────────────────────────

  interface Builtin {
    id: 'favorites' | 'later' | 'downloads'
    label: string
    count: number
    to: string
  }

  const builtins = computed<Builtin[]>(() => [
    {
      id: 'favorites',
      label: t('library.favorites'),
      count: library.favorites.length,
      to: '/?feedMode=favorites',
    },
    {
      id: 'later',
      label: t('library.watchLater'),
      count: library.ids(WATCH_LATER).length,
      to: '/video/later',
    },
    ...(offline.available
      ? [
          {
            id: 'downloads' as const,
            label: t('videoSection.tabs.downloads'),
            count: offline.mine.length,
            to: offline.downloadsPath,
          },
        ]
      : []),
  ])

  // ─── свои списки ────────────────────────────────────────────────────────────

  function labelOf(row: ShelfRow): string {
    return row.name || (row.collection ? t('media.untitled') : t('library.untitledPlaylist'))
  }

  const rows = computed<ShelfRow[]>(() =>
    me.value
      ? sortShelf(
          [
            ...publicRows(collections.collectionsOf(me.value)),
            ...privateRows(library, collections.replacing),
          ],
          labelOf
        )
      : []
  )

  const kindFilter = ref<ShelfKindFilter>(section ?? 'all')
  const visibilityFilter = ref<ShelfVisibilityFilter>('all')
  const search = ref('')
  const filtering = computed(
    () => !!search.value.trim() || kindFilter.value !== 'all' || visibilityFilter.value !== 'all'
  )

  const kindTotals = computed(() => kindCounts(rows.value, visibilityFilter.value))
  const visibilityTotals = computed(() => visibilityCounts(rows.value, kindFilter.value))
  const shown = computed(() =>
    filterShelf(rows.value, kindFilter.value, visibilityFilter.value, search.value, labelOf)
  )

  /** «Создать»: что внутри — по выбранному фильтру, кто видит — тоже. */
  function create(): void {
    editor.open({
      mode: 'create',
      kind: kindFilter.value === 'all' ? 'video' : kindFilter.value,
      ...(section ? { kinds: [section] } : {}),
      visibility: visibilityFilter.value === 'public' ? 'public' : 'private',
    })
  }

  // ─── переименование личного списка ──────────────────────────────────────────

  const renaming = ref<string | null>(null)
  const nameDraft = ref('')

  function saveName(): void {
    const listId = renaming.value
    const name = nameDraft.value.trim()
    if (!listId || !name) return
    library.renamePlaylist(listId, name)
    renaming.value = null
  }

  // ─── действия строки ────────────────────────────────────────────────────────

  function onAction(row: ShelfRow, action: ShelfAction): void {
    const c = row.collection
    if (c) {
      if (action === 'edit') editor.open({ mode: 'edit', kind: c.kind, rootTxid: c.txid })
      else if (action === 'share') void share(c.txid)
      else if (action === 'chat')
        shareToChat({ link: chatLinks.collection(c.txid), title: labelOf(row) })
      else if (action === 'delete') confirmDeletePublic(row)
      else if (action === 'dismiss') collections.dismissFailed(c.txid)
      else if (action === 'make-private') makePrivate(c)
      return
    }
    if (action === 'rename') {
      nameDraft.value = library.nameOf(row.key)
      renaming.value = row.key
    } else if (action === 'make-public') makePublic(row.key)
    else if (action === 'delete') confirmDeletePrivate(row)
  }

  async function share(txid: string): Promise<void> {
    if (await copyText(publicCollectionUrl(txid)))
      appToast.success({ message: t('collections.linkCopied') })
  }

  function confirmDeletePublic(row: ShelfRow): void {
    const c = row.collection!
    confirm({
      title: t('shelf.deleteTitle', { name: labelOf(row) }),
      content: t('collections.deleteConfirmText'),
      okText: t('collections.delete'),
      danger: true,
      cancelText: t('collections.cancel'),
      onOk: async () => {
        try {
          await collections.remove(c.txid, draftOf(c))
          appToast.success({ message: t('collections.deleteSent') })
        } catch (e) {
          appToast.error({ message: userErrorText(e, t('collections.sendFailed')) })
        }
      },
    })
  }

  function confirmDeletePrivate(row: ShelfRow): void {
    confirm({
      title: t('shelf.deleteTitle', { name: labelOf(row) }),
      content: t('library.deleteConfirmText'),
      okText: t('library.delete'),
      danger: true,
      cancelText: t('library.cancel'),
      onOk: () => {
        if (library.deletePlaylist(row.key)) appToast.success({ message: t('shelf.deleted') })
      },
    })
  }
  return {
    me,
    builtins,
    create,
    KIND_FILTERS,
    VISIBILITY_FILTERS,
    kindFilter,
    visibilityFilter,
    kindTotals,
    visibilityTotals,
    rows,
    SEARCH_FROM,
    search,
    shown,
    labelOf,
    onAction,
    filtering,
    publicReady,
    publicStatus,
    reload,
    renaming,
    nameDraft,
    saveName,
  }
}
