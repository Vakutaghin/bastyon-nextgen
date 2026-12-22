import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useListVisibility, type ConfirmListAction } from './use-list-visibility'
import { useCollectionEditorStore } from '@/stores/collection-editor-store'
import { useMediaLibrary } from '@/composables/use-media-library'
import { useDocumentTitle } from '@/composables/use-document-title'
import { isPlaylistId, type LibraryKind } from '@/services/media-library/media-library-doc'
export function usePrivateCollection(confirm: ConfirmListAction) {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const { library, collections } = useMediaLibrary()
  const { makePublic } = useListVisibility(confirm)

  const listId = computed(() =>
    typeof route.params.listId === 'string' ? route.params.listId : ''
  )
  const list = computed(() => library.doc.lists[listId.value])
  const kind = computed<LibraryKind>(() => list.value?.kind ?? 'video')
  const exists = computed(() => isPlaylistId(listId.value) && !!list.value && !list.value.deleted)
  const replacing = computed(() => collections.replacing(listId.value))

  const title = computed(() => library.nameOf(listId.value) || t('library.untitledPlaylist'))
  useDocumentTitle(() => title.value)

  const renaming = ref(false)
  const name = ref('')

  function startRename(): void {
    name.value = library.nameOf(listId.value)
    renaming.value = true
  }

  function saveName(): void {
    if (library.renamePlaylist(listId.value, name.value)) renaming.value = false
  }

  function confirmDelete(): void {
    confirm({
      title: t('shelf.deleteTitle', { name: title.value }),
      content: t('library.deleteConfirmText'),
      okText: t('library.delete'),
      danger: true,
      cancelText: t('library.cancel'),
      onOk: () => {
        library.deletePlaylist(listId.value)
        void router.replace('/collections')
      },
    })
  }

  watch(listId, () => {
    renaming.value = false
  })
  const editor = useCollectionEditorStore()
  function edit() {
    if (!exists.value || replacing.value) return
    editor.open({
      mode: 'private',
      listId: listId.value,
      kind: kind.value,
      caption: library.nameOf(listId.value),
      initialIds: library.ids(listId.value),
    })
  }
  return {
    listId,
    kind,
    exists,
    replacing,
    title,
    renaming,
    name,
    startRename,
    saveName,
    confirmDelete,
    makePublic,
    edit,
  }
}
