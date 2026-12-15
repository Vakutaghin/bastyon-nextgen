import { useRoute } from 'vue-router'
import { usePlayablePosts } from '@/features/media/use-playable-posts'
import type { LibraryKind } from '@/services/media-library/media-library-doc'
import { useProfileVideoFilters, useTopTags } from './use-profile-video-filters'
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { useMediaFeed, type AuthorOrder, type MediaFeedSource } from '@/composables/use-media-feed'
import { useMediaLibrary } from '@/composables/use-media-library'
import { useCollectionEditorStore } from '@/stores/collection-editor-store'
import { userName } from '@/services/user-names'

export interface AuthorMediaProps {
  address: string
  kind: LibraryKind
}

// Смена вида медиа или автора создает новую вкладку со своей пагинацией и темами.
export function useAuthorMedia(props: AuthorMediaProps) {
  const route = useRoute()
  const { t } = useI18n()
  const authStore = useAuthStore()
  const editor = useCollectionEditorStore()
  const { collections } = useMediaLibrary()

  const isOwn = computed(
    () =>
      authStore.isUserAuthenticated &&
      !!authStore.getUserAddress &&
      authStore.getUserAddress === props.address
  )
  const list = computed(() => collections.ofKind(props.address, props.kind))
  const status = computed(() => collections.statusOf(props.address))

  watch(
    () => props.address,
    (address) => {
      if (address) void collections.loadAuthor(address)
    },
    { immediate: true }
  )

  const author = toRef(props, 'address')
  const mediaKind = props.kind === 'audio' ? 'audio' : 'video'
  const isVideo = props.kind === 'video'
  const filters = useProfileVideoFilters()
  const feed = useMediaFeed({
    type: mediaKind,
    source: computed<MediaFeedSource>(() => (isVideo && filters.query.value ? 'search' : 'author')),
    query: computed(() => (isVideo ? filters.query.value : '')),
    author,
    order: computed<AuthorOrder>(() => (isVideo ? filters.order.value : 'new')),
    tags: computed(() => (isVideo ? filters.tags.value : [])),
    enabled: computed(() => props.kind !== 'posts'),
  })
  const allowed = usePlayablePosts()
  const posts = computed(() =>
    allowed(feed.posts.value.filter((post) => post.author?.address === props.address))
  )
  const topTags = useTopTags(
    posts,
    () => !!filters.query.value || !!filters.tag.value,
    () => filters.tag.value
  )

  // Поиск — по Enter, как в ленте постов; крестик в поле возвращает все ролики.
  const draft = ref(filters.query.value)
  watch(filters.query, (q) => (draft.value = q))
  watch(draft, (value) => {
    if (!value && filters.query.value) filters.setQuery('')
  })

  function submitSearch(): void {
    const q = draft.value.trim()
    if (q !== filters.query.value) filters.setQuery(q)
  }

  const tagOptions = computed(() => [
    { value: '', label: t('profile.videos.allTags') },
    ...topTags.value.map((tag) => ({ value: tag, label: `#${tag}` })),
  ])

  const videoEmptyText = computed(() =>
    filters.query.value || filters.tag.value
      ? t('profile.videos.nothingFound')
      : t('collections.noMedia.video')
  )

  const source = computed(() => ({
    title: userName(props.address),
    path: route.fullPath,
  }))

  function create(): void {
    if (isOwn.value && props.kind !== 'posts') editor.open({ mode: 'create', kind: props.kind })
  }

  function reloadCollections() {
    if (props.address) void collections.loadAuthor(props.address, true)
  }
  return {
    isOwn,
    list,
    status,
    reloadCollections,
    create,
    filters,
    draft,
    submitSearch,
    tagOptions,
    videoEmptyText,
    feed,
    posts,
    source,
  }
}
