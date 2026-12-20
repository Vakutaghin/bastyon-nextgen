import type { GetHierarchicalStripPost } from '@/types/rpc-responses/get-hierarchical-strip'
import type { useFiltersStore } from '@/stores/filters-store'
import { tagMatcher } from './tag-match'
import type { Scope, useFeedFilters } from './use-feed-filters'
import { buildFeedQueryByTab, type FeedQueryContext } from '@/composables/helpers/feed-queries'
import { fetchDatePage, isSparseFeed, type DatePage } from '@/composables/helpers/date-feed'
import {
  byComments,
  byScore,
  byTime,
  mergeSources,
  passesReputation,
  toRawPage,
  type PageSource,
} from '@/composables/helpers/feed-pager'

/** Вкладки со своим источником — не лента по дате: «Подписки», «Избранное», «Обсуждаемое». */
const OWN_SOURCE_TABS = new Set([2, 6, 7])
/** Где действует «Репутация авторов»: не в «Подписках» и не в «Избранном» — их выбрали вы. */
const REPUTATION_TABS = new Set([1, 3, 4, 5, 7])
const NEW_POSTS_PEEK = 20

export function createFeedPages(
  filtersStore: ReturnType<typeof useFiltersStore>,
  filters: ReturnType<typeof useFeedFilters>,
  address: () => string,
  initialLimit: number,
  pageSize: number
) {
  const { buildContentTypes, categoryFilterTags, tabLanguages, feedScopes } = filters
  let feedHeight = 0
  function setHeight(height: number) {
    feedHeight = height
  }

  function feedContext(currentTxid: string, count: number, scope: Scope): FeedQueryContext {
    return {
      currentTxid,
      count,
      ...scope,
      contentTypes: buildContentTypes(),
      userAddress: address(),
      topFirst: filtersStore.topFirst,
      depth: filtersStore.topFeedDepth,
      height: currentTxid === '' ? 0 : feedHeight,
    }
  }

  /** Страница ленты: по дате — через date-feed (редкий язык), остальное — своим запросом вкладки. */
  async function fetchFeedPage(ctx: FeedQueryContext, jump = true): Promise<DatePage> {
    const tab = Number(filtersStore.activeTab)
    if (ctx.topFirst || OWN_SOURCE_TABS.has(tab)) {
      return { response: await buildFeedQueryByTab(tab, ctx), requested: ctx.count }
    }
    return fetchDatePage(ctx, { jump })
  }

  /** Хоть один язык ленты нода отдаёт по одному посту (date-feed.ts). */
  function anySparse(): boolean {
    const tab = Number(filtersStore.activeTab)
    if (filtersStore.topFirst || OWN_SOURCE_TABS.has(tab)) return false
    const contentTypes = buildContentTypes()
    return feedScopes().some((scope) => isSparseFeed({ ...scope, contentTypes }))
  }

  /**
   * Страницы ленты. У одного языка курсор — txid последнего поста, как у
   * ноды. Языков несколько — лента каждого своя (со своей высотой блока), а
   * страницы сливаются (feed-pager): по дате, в «Лучшем» по оценкам, в
   * «Обсуждаемом» по числу комментариев. `head` — проверка новых сверху:
   * от последнего блока и без прыжка через перерыв.
   */
  function openPageSource(head = false): PageSource {
    const scopes = feedScopes()
    const lane = (scope: Scope, count: (cursor: string) => number): PageSource => {
      let height = 0
      return async (cursor) => {
        const ctx = feedContext(cursor, count(cursor), scope)
        if (head) ctx.height = 0
        else if (scopes.length > 1) ctx.height = cursor === '' ? 0 : height
        const raw = toRawPage(await fetchFeedPage(ctx, !head), cursor)
        if (cursor === '' && !head) {
          height = raw.height
          if (scopes.length === 1) feedHeight = raw.height
        }
        return raw
      }
    }
    if (head) {
      const sources = scopes.map((l) => lane(l, () => NEW_POSTS_PEEK))
      return sources.length === 1 ? sources[0]! : mergeSources(sources, mergeKey(), NEW_POSTS_PEEK)
    }
    if (scopes.length === 1) {
      return lane(scopes[0]!, (cursor) => (cursor === '' ? initialLimit : pageSize))
    }
    return mergeSources(
      scopes.map((l) => lane(l, () => pageSize)),
      mergeKey(),
      pageSize
    )
  }

  function mergeKey() {
    if (Number(filtersStore.activeTab) === 7) return byComments
    return filtersStore.topFirst ? byScore : byTime
  }

  /** Проверяем и новые посты, и обычные страницы, включая ответы старых нод. */
  function visibleFilter(): ((post: GetHierarchicalStripPost) => boolean) | null {
    const tab = Number(filtersStore.activeTab)
    if (tab === 6) return null
    const min = REPUTATION_TABS.has(tab) ? filtersStore.minReputation : null
    const me = address()
    const strict = filtersStore.matchAllTags && filtersStore.selectedTags.length > 0
    if (min == null && !filtersStore.excludedCategories.length && !strict) return null
    const matches = new Map(
      tabLanguages().map(
        (lang) =>
          [
            lang,
            tagMatcher(
              strict ? filtersStore.selectedTags : [],
              strict ? categoryFilterTags(lang) : [],
              categoryFilterTags(lang, true)
            ),
          ] as const
      )
    )
    const fallback = matches.values().next().value
    return (post) => {
      if (min != null && !passesReputation(post, min, me)) return false
      const match = matches.get(post.l) ?? fallback
      return match?.(post.t) ?? true
    }
  }

  return { openPageSource, visibleFilter, anySparse, setHeight }
}
