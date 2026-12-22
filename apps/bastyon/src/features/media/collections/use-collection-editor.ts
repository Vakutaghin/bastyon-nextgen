// Окно «Создать» и правка своей публичной коллекции.
//
// Новый список: «Что внутри» (видео, аудио, публикации) и «Кто видит» (только
// я — личный список в данных аккаунта, все — коллекция в блокчейне). Личный
// создаётся сразу; публичный уходит в сеть одной транзакцией, поэтому всё
// собирается здесь, по «Создать». Записи добавляются из «Избранного» и, у
// плейлиста, из своих роликов или треков.
//
// Правки в блокчейне ограничены (5 в месяц на коллекцию): всё меняется здесь и
// уходит одной транзакцией по «Сохранить». Обложка по умолчанию — превью
// первого элемента.

import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { computed, ref, shallowRef, watch, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { useRestrictionForPost } from '@/features/posts/use-post-restriction'
import { useUIStore } from '@/stores/ui-store'
import { useCollectionEditorStore, type ListVisibility } from '@/stores/collection-editor-store'
import { AUTO_COVER_KEY, draftOf, type CollectionView } from '@/stores/collections-store'
import { useMediaLibrary } from '@/composables/use-media-library'
import { useCollectionPicker } from './use-collection-picker'
import { fetchCollectionItems } from '@/services/collections/collections-api'
import {
  COLLECTION_CAPTION_MAX,
  COLLECTION_EDIT_LIMIT,
  COLLECTION_MAX_ITEMS,
  collectionPayload,
  collectionPayloadBytes,
  validateCollectionDraft,
  type CollectionDraft,
  type CollectionKind,
} from '@/services/collections/collection-model'
import { LIBRARY_LIST_MAX } from '@/services/media-library/media-library-doc'
import { fetchMediaInfo } from '@/services/media/media-info'
import { mediaCover, mediaTitle, mediaTypeOf, postId } from '@/services/media/media-post'
import { fileToBase64, resizeImageBase64 } from '@/helpers/common/resize-image'
import { uploadImage } from '@/services/image-upload-service'
import type { AdaptedPost } from '@/types/adapted-post'
import { usePointerReorder } from '@/composables/use-pointer-reorder'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
const ALL_KINDS: readonly CollectionKind[] = ['video', 'audio', 'posts']
export const VISIBILITIES: readonly ListVisibility[] = ['private', 'public']
export function useCollectionEditor() {
  const restriction = useRestrictionForPost()
  const { imageBlocked } = useTorMedia()
  const { t } = useI18n()
  const router = useRouter()
  const store = useCollectionEditorStore()

  const uiStore = useUIStore()
  const { library, collections } = useMediaLibrary()

  const mode = computed(() => store.target?.mode ?? 'create')
  const chosenKind = ref<CollectionKind>('posts')
  const visibility = ref<ListVisibility>('private')
  const kind = computed<CollectionKind>(() =>
    mode.value !== 'create' ? (store.target?.kind ?? 'posts') : chosenKind.value
  )
  const kindChoices = computed(() => store.target?.kinds ?? ALL_KINDS)
  /** Публичная: правка своей коллекции или новый список «для всех». */
  const isPublic = computed(() => mode.value === 'edit' || visibility.value === 'public')
  const maxItems = computed(() => (isPublic.value ? COLLECTION_MAX_ITEMS : LIBRARY_LIST_MAX))

  const title = computed(() => {
    if (mode.value !== 'create') return t(`collections.editor.editTitle.${kind.value}`)
    return store.target?.replaces ? t('lists.makePublicTitle') : t('lists.createTitle')
  })

  const loading = ref(false)
  const saving = ref(false)
  const uploading = ref(false)
  const errorText = ref('')
  const caption = ref('')
  const description = ref('')
  /** Своя обложка; пусто — автоматическая. */
  const customImage = ref('')
  const ids = ref<string[]>([])
  const posts = shallowRef<Map<string, AdaptedPost | null>>(new Map())
  const autoCover = ref<string | null>(null)
  const loaded = shallowRef<CollectionView | null>(null)

  /** Подходит ли запись спискам этого типа: у публикаций — любая. */
  function fits(post: AdaptedPost | null | undefined, k: CollectionKind): boolean {
    return k === 'posts' || !post || mediaTypeOf(post) === k
  }

  function setKind(k: CollectionKind): void {
    if (k === chosenKind.value) return
    chosenKind.value = k
    // Ролики не попадут в аудиоплейлист и наоборот: выбранное другого типа убираем.
    ids.value = ids.value.filter((id) => fits(posts.value.get(id), k))
    pickSource.value = defaultSource(k)
  }

  // Названия новых элементов — по мере добавления.
  watch(ids, async (list) => {
    const missing = list.filter((id) => !posts.value.has(id))
    if (!missing.length) return
    const seq = store.seq
    const found = await fetchCollectionItems(missing).catch(() => [])
    if (seq !== store.seq) return
    const map = new Map(posts.value)
    missing.forEach((id, i) => map.set(id, found[i] ?? null))
    posts.value = map
  })

  // Обложка по умолчанию — превью первого доступного элемента.
  watch(
    () =>
      ids.value
        .map((id) => posts.value.get(id))
        .find((p) => p && !restriction(p) && (mediaTypeOf(p) || p.images.length)),
    async (first, _, onCleanup) => {
      let stale = false
      onCleanup(() => {
        stale = true
      })
      autoCover.value = null
      if (!first) return
      if (!mediaTypeOf(first)) {
        autoCover.value = first.images[0] ?? null
        return
      }
      const info = await fetchMediaInfo([first.videoUrl!])
      if (!stale) autoCover.value = mediaCover(first, info.get(first.videoUrl!))
    }
  )

  const coverShown = computed(() =>
    imageBlocked.value ? null : safeHttpImageUrl(customImage.value || autoCover.value)
  )

  const {
    me,
    defaultSource,
    pickSource,
    pickSources,
    pickPosts,
    pickHasMore,
    pickLoading,
    pickMore,
    pickEmptyText,
  } = useCollectionPicker(kind)
  function togglePick(post: AdaptedPost): void {
    const id = postId(post)
    if (ids.value.includes(id)) ids.value = ids.value.filter((x) => x !== id)
    else if (ids.value.length < maxItems.value) {
      posts.value = new Map(posts.value).set(id, post)
      ids.value = [...ids.value, id]
    }
  }

  // --- Порядок ---

  const listRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('listRef')
  const { dragIndex, onPointerDown, onHandleKey } = usePointerReorder(
    listRef,
    (from, to) => {
      const next = [...ids.value]
      const [moved] = next.splice(from, 1)
      if (moved) next.splice(to, 0, moved)
      ids.value = next
    },
    () => ids.value.length
  )

  function removeAt(index: number): void {
    ids.value = ids.value.filter((_, i) => i !== index)
  }

  function itemTitle(id: string): string {
    const post = posts.value.get(id)
    if (post === null) return t('collections.itemRemoved')
    if (!post) return '…'
    const denied = restriction(post)
    if (denied) return t('postCard.visibility.' + denied.reason)
    return mediaTitle(post) || t('media.untitled')
  }

  // --- Обложка ---

  const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

  function pickCover(): void {
    fileInput.value?.click()
  }

  async function onCoverFile(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const seq = store.seq
    uploading.value = true
    try {
      const base64 = await resizeImageBase64(await fileToBase64(file), {
        maxWidth: 1080,
        maxHeight: 1080,
      })
      const url = await uploadImage(base64)
      if (seq === store.seq) customImage.value = url
    } catch {
      appToast.error({ message: t('collections.editor.coverFailed') })
    } finally {
      if (seq === store.seq) uploading.value = false
    }
  }

  // --- Сохранение ---

  function draft(): CollectionDraft {
    const original = loaded.value
    const base: CollectionDraft = original
      ? draftOf(original, ids.value)
      : {
          kind: kind.value,
          caption: '',
          description: '',
          image: '',
          lang: uiStore.contentLanguage,
          contentIds: [...ids.value],
          settings: {},
        }
    const settings = { ...(base.settings ?? {}) }
    // Своей обложки нет — пусть подставится превью первого элемента (withAutoCover).
    const image =
      customImage.value ||
      (typeof settings[AUTO_COVER_KEY] === 'string' ? (settings[AUTO_COVER_KEY] as string) : '')
    return {
      ...base,
      kind: original?.kind ?? kind.value,
      caption: caption.value,
      description: description.value,
      image,
      settings,
    }
  }

  const bytes = computed(() => collectionPayloadBytes(collectionPayload(draft())))
  const invalid = computed(() => {
    if (isPublic.value) return validateCollectionDraft(draft())
    const name = caption.value.trim()
    if (!name || [...name].length > COLLECTION_CAPTION_MAX) return 'caption'
    return ids.value.length > LIBRARY_LIST_MAX ? 'tooMany' : null
  })
  const changed = computed(() => {
    if (mode.value === 'private')
      return (
        caption.value.trim() !== store.target?.caption ||
        ids.value.join() !== store.target?.initialIds?.join()
      )
    const original = loaded.value
    if (!original) return mode.value === 'create'
    const d = draft()
    return (
      d.caption.trim() !== original.caption ||
      d.description.trim() !== original.description ||
      (customImage.value || '') !==
        (original.image !== original.settings[AUTO_COVER_KEY] ? original.image : '') ||
      d.contentIds.join(',') !== original.contentIds.join(',')
    )
  })
  preventReloadWhile(
    () =>
      saving.value ||
      uploading.value ||
      (store.isOpen &&
        !!store.target &&
        (mode.value === 'create'
          ? !!(caption.value || description.value || customImage.value || ids.value.length)
          : changed.value))
  )
  const canSave = computed(
    () =>
      !loading.value &&
      !saving.value &&
      !uploading.value &&
      !!me.value &&
      !invalid.value &&
      changed.value
  )

  const saveLabel = computed(() => {
    if (mode.value !== 'create') return t('collections.editor.save')
    return store.target?.replaces ? t('lists.publish') : t('collections.editor.create')
  })

  const noteText = computed(() => {
    if (!isPublic.value) return t('lists.privateNote')
    if (mode.value !== 'create')
      return t('collections.editor.editNote', { max: COLLECTION_EDIT_LIMIT })
    return store.target?.replaces ? t('lists.makePublicNote') : t('collections.editor.createNote')
  })

  watch(invalid, (reason) => {
    if (reason === 'tooBig') errorText.value = t('collections.invalid.tooBig')
    else if (reason === 'tooMany')
      errorText.value = isPublic.value ? t('collections.invalid.tooMany') : t('library.full')
    else if (errorText.value && !loading.value) errorText.value = ''
  })

  async function save(): Promise<void> {
    if (!canSave.value || !store.isOpen || library.owner !== me.value) return
    const snapshot = store.target
    const id = snapshot?.replaces || snapshot?.listId
    if (
      id &&
      (collections.replacing(id) ||
        library.nameOf(id) !== snapshot?.caption ||
        library.ids(id).join() !== snapshot?.initialIds?.join())
    ) {
      errorText.value = t('collections.loadFailed')
      return
    }
    if (!isPublic.value) {
      savePrivate()
      return
    }
    const seq = store.seq
    const owner = me.value
    const stale = () => !store.isOpen || seq !== store.seq || me.value !== owner
    saving.value = true
    errorText.value = ''
    try {
      const replaces = store.target?.replaces
      const original = loaded.value
      if (original) {
        const result = await collections.edit(original.txid, draft())
        if (stale()) return
        appToast.success({
          message:
            result === 'queued'
              ? t('collections.queued', { name: caption.value })
              : t('collections.saved'),
        })
      } else {
        const txid = await collections.create(draft(), replaces)
        if (stale()) return
        appToast.success({ message: replaces ? t('lists.madePublic') : t('collections.created') })
        void router.push(`/collection/${txid}`)
      }
      store.close()
    } catch (e) {
      if (!stale()) errorText.value = userErrorText(e, t('collections.sendFailed'))
    } finally {
      if (seq === store.seq) saving.value = false
    }
  }

  function savePrivate(): void {
    const name = caption.value.trim()
    if (mode.value === 'private') {
      const target = store.target
      const id = target?.listId
      if (!id || !library.editPlaylist(id, name, ids.value)) {
        errorText.value = t('collections.loadFailed')
        return
      }
      store.close()
      return
    }
    const id = library.createPlaylist(kind.value, name, ids.value)
    if (!id) {
      errorText.value = t('library.tooManyPlaylists')
      return
    }
    appToast.success({ message: t('lists.created', { name }) })
    store.close()
    void router.push(`/library/${id}`)
  }

  function close(): void {
    if (!saving.value) store.close()
  }
  // --- Открытие ---

  watch(
    () => store.seq,
    async (seq) => {
      const target = store.target
      if (!target || !store.isOpen) return
      loading.value = false
      saving.value = false
      uploading.value = false
      errorText.value = ''
      loaded.value = null
      chosenKind.value = target.kind
      visibility.value = target.visibility ?? 'private'
      caption.value = target.caption ?? ''
      description.value = ''
      customImage.value = ''
      ids.value = [...(target.initialIds ?? [])]
      posts.value = new Map()
      pickSource.value = defaultSource(target.kind)
      if (target.mode === 'edit' && target.rootTxid) {
        loading.value = true
        try {
          const result = await collections.loadCollection(target.rootTxid)
          if (seq !== store.seq) return
          if (!result || result.collection.address !== me.value || result.collection.pending)
            throw new Error('not found')
          const original = result.collection
          loaded.value = original
          caption.value = original.caption
          description.value = original.description
          const auto = original.settings[AUTO_COVER_KEY]
          customImage.value = original.image && original.image !== auto ? original.image : ''
          ids.value = [...original.contentIds]
          const map = new Map<string, AdaptedPost | null>()
          original.contentIds.forEach((id, i) => map.set(id, result.items[i] ?? null))
          posts.value = map
        } catch {
          if (seq === store.seq) errorText.value = t('collections.loadFailed')
        } finally {
          if (seq === store.seq) loading.value = false
        }
      }
    },
    { immediate: true }
  )

  return {
    store,
    title,
    loading,
    saving,
    mode,
    kindChoices,
    kind,
    setKind,
    visibility,
    isPublic,
    caption,
    description,
    bytes,
    coverShown,
    customImage,
    uploading,
    pickCover,
    onCoverFile,
    ids,
    maxItems,
    dragIndex,
    onPointerDown,
    onHandleKey,
    posts,
    itemTitle,
    removeAt,
    pickSources,
    pickSource,
    pickPosts,
    togglePick,
    pickHasMore,
    pickLoading,
    pickMore,
    pickEmptyText,
    noteText,
    errorText,
    close,
    saveLabel,
    save,
    canSave,
  }
}
