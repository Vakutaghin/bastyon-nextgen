import { useElementRef } from '@/services/layers/trigger'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useProfileFeed } from '@/composables/use-profile-feed'
import { useLoadMoreSentinel } from '@/composables/use-load-more-sentinel'
import { usePostsStore } from '@/stores/posts-store'
import { usePinnedPostsStore } from '@/stores/pinned-posts-store'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import type { AdaptedPost } from '@/composables/use-feed'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { usePinnedPost } from '@/features/profile/use-pinned-post'
import { useProfilePostSearch } from '@/features/profile/use-profile-post-search'
export function useAuthorPosts(
  props: {
    address: string
    profile?: UserProfile | null
    /** Язык контента для getprofilefeed: '' — все языки, 'ru'/'en' и т.д. Если не задан, используется 'ru'. */
    lang?: string
  },
  onProfileLoaded: (profile: UserProfile) => void
) {
  const route = useRoute()
  const router = useRouter()

  const {
    allPosts: loadedPosts,
    userProfile,
    isLoading,
    isLoadingMore,
    error,
    hasMore,
    refetch,
    loadMoreTrigger,
  } = useProfileFeed({
    address: props.address,
    ...(props.lang !== undefined && { lang: props.lang }),
  })

  const postsStore = usePostsStore()

  /** Удалённый в этой сессии пост исчезает из ленты сразу, а не после F5 (N12). */
  const isDeleted = (p: AdaptedPost): boolean =>
    postsStore.isPostDeleted(p.id) ||
    postsStore.isPostDeleted(p.txid) ||
    postsStore.isPostDeleted(p.hash)

  // ── Закреплённый пост — первым; в ленте на своём месте его уже нет ────
  const pinnedPosts = usePinnedPostsStore()
  const pinned = usePinnedPost(
    () => props.address,
    () => pinnedPosts.pinOf(props.address)
  )
  const pinnedPost = computed<AdaptedPost | null>(() =>
    pinned.value && !isDeleted(pinned.value) ? pinned.value : null
  )

  const allPosts = computed(() =>
    loadedPosts.value.filter(
      (p) => !isDeleted(p) && !(pinnedPost.value && p.txid === pinnedPost.value.txid)
    )
  )
  const shownCount = computed<number>(() => allPosts.value.length + (pinnedPost.value ? 1 : 0))

  // ── Поиск по постам автора ────────────────────────────────────────────
  const query = computed<string>(() =>
    typeof route.query.q === 'string' ? route.query.q.trim() : ''
  )
  const draft = ref(query.value)
  watch(query, (q) => (draft.value = q))
  // Крестик в поле: поиск сброшен — снова лента.
  watch(draft, (value) => {
    if (!value && query.value) submitSearch()
  })

  function submitSearch(): void {
    const q = draft.value.trim()
    if (q === query.value) return
    const next = { ...route.query }
    if (q) next.q = q
    else delete next.q
    void router.replace({ query: next })
  }

  const search = useProfilePostSearch(
    () => props.address,
    () => query.value
  )
  const foundPosts = computed(() => search.posts.value.filter((p) => !isDeleted(p)))
  const { el: searchSentinel, setRef: setSearchSentinel } = useElementRef()
  const { el: more, setRef: setLoadMoreTrigger } = useElementRef()
  watch(
    more,
    (el) => {
      loadMoreTrigger.value = el
    },
    { flush: 'sync' }
  )
  useLoadMoreSentinel(searchSentinel, search.loadMore)

  watch(userProfile, (newProfile) => {
    if (newProfile) onProfileLoaded(newProfile)
  })

  const authorOverride = computed(() => {
    const p = props.profile || userProfile.value
    if (!p) return null
    return {
      name: p.name || '',
      address: p.address || '',
      avatar: resolveAvatarUrl(p) ?? null,
      reputation: p.reputation || 0,
      letter: p.name?.charAt(0) || '?',
    }
  })

  return {
    draft,
    submitSearch,
    search,
    foundPosts,
    setSearchSentinel,
    allPosts,
    pinnedPost,
    authorOverride,
    shownCount,
    isLoading,
    isLoadingMore,
    error,
    hasMore,
    setLoadMoreTrigger,
    refetch,
  }
}
