import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/blockchain'
import { requireAuth } from '@/composables/use-auth-gate'
import { usePlayablePosts } from './use-playable-posts'
import { useMediaFeed, type MediaFeedSource } from '@/composables/use-media-feed'
import { AUDIO_RUBRICS, AUDIO_RUBRIC_TAGS, type AudioRubric } from '@/services/media/audio-rubrics'
import { loadSectionView, saveSectionView } from '@/services/media/media-section-view'
import type { MediaType } from '@/services/media/media-post'

export const SORTS = ['fresh', 'best'] as const
const sections = {
  video: ['home', 'subscriptions', 'playlists', 'favorites', 'later', 'downloads', 'uploads'],
  audio: ['home', 'subscriptions', 'favorites', 'playlists', 'downloads'],
} as const

export function useMediaSection(kind: MediaType) {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const auth = useAuthStore()
  const prefix = kind + 'Section'
  const tabs = sections[kind].map((id) => ({
    id,
    labelKey: prefix + '.tabs.' + id,
    to: id === 'uploads' ? '/my-videos' : '/' + kind + (id === 'home' ? '' : '/' + id),
  }))
  const tab = computed(() =>
    auth.isUserAuthenticated
      ? (tabs.find((item) => item.id !== 'uploads' && item.id === route.params.tab)?.id ?? 'home')
      : 'home'
  )
  function onTabClick(e: MouseEvent, item: (typeof tabs)[number]) {
    if (item.id === 'home' || auth.isUserAuthenticated) return
    e.preventDefault()
    requireAuth(() => void router.push(item.to))
  }
  const query = computed(() => (typeof route.query.q === 'string' ? route.query.q.trim() : ''))
  const draft = ref(query.value)
  watch(query, (q) => (draft.value = q))
  function submitSearch() {
    const q = draft.value.trim()
    draft.value = q
    void router.push({ path: route.path, query: { ...route.query, q: q || undefined } })
  }

  // В ссылке на источник очереди сохраняем рубрику и сортировку.
  const sort = computed({
    get: () => (route.query.sort === 'best' ? ('best' as const) : ('fresh' as const)),
    set: (sort: (typeof SORTS)[number]) =>
      void router.replace({ query: { ...route.query, sort: sort === 'fresh' ? undefined : sort } }),
  })
  const rubric = computed({
    get: () => AUDIO_RUBRICS.find((r) => r === route.query.rubric) ?? 'all',
    set: (rubric: AudioRubric) =>
      void router.replace({
        query: { ...route.query, rubric: rubric === 'all' ? undefined : rubric },
      }),
  })
  const tags = computed(() =>
    kind === 'audio' && tab.value === 'home' && !query.value
      ? [...AUDIO_RUBRIC_TAGS[rubric.value]]
      : []
  )
  const source = computed<MediaFeedSource>(() =>
    query.value
      ? 'search'
      : tab.value === 'subscriptions'
        ? 'subscriptions'
        : kind === 'video'
          ? sort.value
          : 'fresh'
  )
  const feedVisible = computed(
    () => !!query.value || tab.value === 'home' || tab.value === 'subscriptions'
  )
  const feed = useMediaFeed({ type: kind, source, query, tags, enabled: feedVisible })
  const allowed = usePlayablePosts()
  // Закрытая публикация остается в режиме постов, но не попадает в очередь или превью.
  const playable = computed(() => allowed(feed.posts.value))
  const view = ref(loadSectionView(kind))
  watch(view, (v) => saveSectionView(kind, v))
  const emptyText = computed(() =>
    query.value
      ? t(prefix + '.nothingFound')
      : tab.value === 'subscriptions'
        ? t(prefix + '.noSubscriptions')
        : undefined
  )
  const feedSource = computed(() => ({
    title: query.value
      ? t(prefix + '.searchResults', { q: query.value })
      : tab.value === 'subscriptions'
        ? t(prefix + '.tabs.subscriptions')
        : kind === 'video'
          ? t('videoSection.sort.' + sort.value)
          : t('audioSection.rubrics.' + rubric.value),
    path: route.fullPath,
  }))
  return {
    tabs,
    tab,
    onTabClick,
    query,
    draft,
    submitSearch,
    sort,
    rubric,
    playable,
    feedVisible,
    feed,
    view,
    emptyText,
    feedSource,
  }
}
