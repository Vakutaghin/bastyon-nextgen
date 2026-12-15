import { usePlayablePosts } from '../use-playable-posts'
import { useMediaFeed, type MediaFeedSource } from '@/composables/use-media-feed'
import { useLibraryList } from '@/composables/use-library-list'
import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { useCollectionEditorStore } from '@/stores/collection-editor-store'
import { FAVORITES } from '@/services/media-library/media-library-doc'
import type { CollectionKind } from '@/services/collections/collection-model'
import type { AdaptedPost } from '@/types/adapted-post'
import { mediaTypeOf } from '@/services/media/media-post'
export function useCollectionPicker(kind: Ref<CollectionKind>) {
  const { t } = useI18n()
  const store = useCollectionEditorStore()
  const authStore = useAuthStore()
  // --- Откуда добавлять: «Избранное» и свои ролики или треки ---

  type PickSource = 'own' | 'favorites'

  const me = computed(() => authStore.getUserAddress || '')
  const pickSource = ref<PickSource>('favorites')
  const pickSources = computed<PickSource[]>(() =>
    kind.value === 'posts' ? ['favorites'] : ['own', 'favorites']
  )

  /** У плейлиста сначала свои записи — так собирают свой альбом или сериал. */
  function defaultSource(k: CollectionKind): PickSource {
    return k === 'posts' ? 'favorites' : 'own'
  }

  // Окно одно на приложение, а тип меняется от открытия к открытию: по ленте на тип.
  const ownEnabled = (k: 'video' | 'audio') =>
    computed(() => store.isOpen && kind.value === k && pickSource.value === 'own' && !!me.value)
  const ownFeeds = {
    video: useMediaFeed({
      type: 'video',
      source: ref<MediaFeedSource>('author'),
      author: me,
      enabled: ownEnabled('video'),
    }),
    audio: useMediaFeed({
      type: 'audio',
      source: ref<MediaFeedSource>('author'),
      author: me,
      enabled: ownEnabled('audio'),
    }),
  }
  const ownFeed = computed(() => ownFeeds[kind.value === 'audio' ? 'audio' : 'video'])

  const favorites = useLibraryList(
    ref(FAVORITES),
    kind,
    computed(() => store.isOpen && pickSource.value === 'favorites')
  )

  const allowed = usePlayablePosts()
  const pickPosts = computed<AdaptedPost[]>(() =>
    allowed(
      pickSource.value === 'own'
        ? ownFeed.value.posts.value.filter((p) => mediaTypeOf(p) === kind.value)
        : favorites.posts.value
    )
  )
  const pickLoading = computed(() =>
    pickSource.value === 'own' ? ownFeed.value.loading.value : favorites.loading.value
  )
  const pickHasMore = computed(() =>
    pickSource.value === 'own' ? ownFeed.value.hasMore.value : favorites.hasMore.value
  )
  const pickEmptyText = computed(() =>
    pickSource.value === 'own'
      ? t(`lists.noOwn.${kind.value === 'audio' ? 'audio' : 'video'}`)
      : t(`library.emptyFavorites.${kind.value}`)
  )

  function pickMore(): void {
    if (pickSource.value === 'own') ownFeed.value.loadMore()
    else favorites.loadMore()
  }

  return {
    me,
    defaultSource,
    pickSource,
    pickSources,
    pickPosts,
    pickHasMore,
    pickLoading,
    pickMore,
    pickEmptyText,
  }
}
