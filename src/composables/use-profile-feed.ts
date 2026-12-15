import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { rpcCallWithAuth } from '@/helpers/api/request'
import type { GetProfileFeedData } from '@/types/rpc-responses/get-profile-feed'
import type { GetHierarchicalStripPost } from '@/types/rpc-responses/get-hierarchical-strip'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { extractPostsFromResponse, mergeRepostContent } from '@/composables/use-feed'
import type { AdaptedPost } from '@/composables/use-feed'
import { preloadLastCommentAuthors } from '@/composables/helpers/feed-enrichment'
import { useAuthStore } from '@/blockchain'
import { usePendingPostsStore } from '@/stores'
import { pendingPostToAdapted } from '@/composables/pending-post-adapter'
import { buildCurrentUserAuthor } from '@/helpers/common/current-user-author'
import { prefetchMargin } from '@/composables/use-load-more-sentinel'

/** Сырой пост из API с минимальным набором полей, нужных для merge репостов. */
interface RawRepostPost {
  repost?: string
  txid?: string
  hash?: string
  id?: string | number
}

/** Элемент `contents` из getprofilefeed — пост либо профиль пользователя. */
type ProfileFeedItem = GetHierarchicalStripPost | UserProfile

/**
 * Параметры для useProfileFeed
 */
export interface UseProfileFeedOptions {
  address: string
  initialLimit?: number
  pageSize?: number
  threshold?: number
  lang?: string
}

/** Свой пост в блоке, а лента его ещё не отдала: как часто и как долго перезагружать. */
const CONFIRMED_RETRY_MS = 15_000
const CONFIRMED_RETRY_WINDOW_MS = 2 * 60_000
/** Страница на экране — через столько наблюдатель уже сказал, где триггер. */
const RECHECK_AFTER_PAGE_MS = 250

/**
 * Infinite scroll для ленты профиля
 */
export function useProfileFeed(options: UseProfileFeedOptions) {
  const { address, initialLimit = 10, pageSize = 10, threshold, lang = '' } = options

  const authStore = useAuthStore()
  const pendingPostsStore = usePendingPostsStore()

  // Это МОЯ лента? Оптимистичные посты показываем только автору в его профиле.
  const isOwnFeed = computed(() => {
    const my = authStore.getUserAddress
    return !!my && my === address
  })

  // Автор для оптимистичных постов — текущий пользователь (профиль из auth-store).
  // Тот же хелпер, что и в превью шапки, чтобы автор не расходился.
  const myAuthor = computed<AdaptedPost['author']>(() =>
    buildCurrentUserAuthor(authStore.getUserProfile, authStore.getUserAddress)
  )

  const allPosts = ref<ReturnType<typeof extractPostsFromResponse>>([])
  const userProfile = ref<UserProfile | null>(null)
  const lastTxid = ref<string>('')
  const hasMore = ref(true)
  const isLoadingMore = ref(false)
  const loadMoreTrigger = ref<HTMLElement | null>(null)
  let intersectionObserver: IntersectionObserver | null = null
  /** Триггер сейчас в зоне догрузки — по последнему отчёту наблюдателя. */
  let triggerInZone = false
  let recheckTimer: ReturnType<typeof setTimeout> | null = null

  // Текущий txid для запроса
  const currentTxidForQuery = ref<string>('')

  // Поколение ленты: растёт при перезагрузке с головы. Обработчик ответа держит
  // паузу на догрузке оригиналов репостов — за это время лента могла уехать,
  // и старая страница доклеивалась поверх новой (S16).
  const feedGeneration = ref(0)

  const queryKey = computed(() => [
    'feed',
    'profile',
    address,
    currentTxidForQuery.value || 'initial',
  ])

  const { data, isLoading, error, refetch } = useQuery<GetProfileFeedData>({
    queryKey: queryKey,
    queryFn: async () => {
      const currentTxid = currentTxidForQuery.value
      const count = currentTxid === '' ? initialLimit : pageSize

      const response = await rpcCallWithAuth<GetProfileFeedData>({
        method: rpcEndpoints.getProfileFeed,
        parameters: [
          0, // height
          currentTxid, // txid
          count, // count
          lang, // lang
          [], // tagsfilter
          [], // type
          [], // _param6
          [], // _param7
          [], // tagsexcluded
          '', // _param9 (reserved)
          address, // address
          '', // keyword
          '', // orderby
          'desc', // ascdesc
        ],
        cachehash: Date.now().toString(36) + Math.random().toString(36).substring(2),
        options: {
          ex: true,
        },
      })
      const contents = Array.isArray(response?.contents)
        ? response.contents.filter((item) => item && typeof item === 'object')
        : []
      await preloadLastCommentAuthors(contents)
      return { ...response, contents }
    },
    staleTime: 0, // Не кешируем, чтобы всегда получать свежие данные
    gcTime: 0,
  })

  // Обработка ошибок
  watch(error, (newError) => {
    if (newError) {
      isLoadingMore.value = false
    }
  })

  // Обработка полученных данных
  watch(
    data,
    async (newData) => {
      const generation = feedGeneration.value
      const requestedTxid = currentTxidForQuery.value

      // При смене ключа Vue Query временно возвращает undefined.
      if (!newData) return
      if (!Array.isArray(newData.contents)) {
        hasMore.value = false
        isLoadingMore.value = false
        return
      }

      // getprofilefeed возвращает `GetProfileFeedData` (с полем `contents`), которое
      // extractPostsFromResponse читает через ветку `feedData.contents`. Структуры
      // пересекаются лишь частично, поэтому требуется широкое приведение через unknown.
      const contents = newData.contents
      const newPosts: AdaptedPost[] = extractPostsFromResponse(
        newData as unknown as Parameters<typeof extractPostsFromResponse>[0]
      )

      // Подгружаем контент оригинальных записей для репостов
      const repostTxids = [
        ...new Set((contents as RawRepostPost[]).filter((p) => p.repost).map((p) => p.repost)),
      ] as string[]
      if (repostTxids.length > 0) {
        try {
          const result = await rpcCallWithAuth<RawRepostPost[]>({
            method: rpcEndpoints.getRawTransactionWithMessageById,
            parameters: [repostTxids],
            cachehash: Date.now().toString(36) + Math.random().toString(36).slice(2),
            options: {},
            state: 1,
          })
          // Удалённый оригинал нода отдаёт null — он не должен ронять остальные.
          const originals = (Array.isArray(result) ? result : []).filter(
            (p): p is RawRepostPost => !!p && typeof p === 'object'
          )
          const originalMap = new Map(originals.map((p) => [p.txid || p.hash || p.id, p]))
          newPosts.forEach((adapted) => {
            if (!adapted.repost) return
            const orig = originalMap.get(adapted.repost)
            if (orig) mergeRepostContent(adapted, orig)
          })
        } catch (err) {
          console.error('[useProfileFeed] Failed to fetch repost content:', err)
        }
      }

      // Пока грузились оригиналы репостов, ленту могли перезагрузить с головы —
      // эта страница относится к прошлому поколению (S16).
      if (generation !== feedGeneration.value) return

      // Извлекаем профиль пользователя из ответа
      const profile = (contents as ProfileFeedItem[]).find(
        (item): item is UserProfile =>
          item.address === address &&
          'name' in item &&
          Boolean(item.name) &&
          !('txid' in item && item.txid)
      )
      if (profile) {
        userProfile.value = profile
      }

      if (requestedTxid === '') {
        allPosts.value = newPosts
      } else {
        const existingIds = new Set(allPosts.value.map((p) => String(p.id)))
        const uniqueNewPosts = newPosts.filter((p) => !existingIds.has(String(p.id)))
        allPosts.value = [...allPosts.value, ...uniqueNewPosts]
      }

      // Согласуем оптимистичный слой: если pending-пост уже пришёл из ленты
      // (его txid среди загруженных) — снимаем pending. Плюс чистим просроченные.
      if (isOwnFeed.value) {
        const serverTxids = new Set(
          allPosts.value.map((p) => p.txid).filter((x): x is string => !!x)
        )
        pendingPostsStore.reconcileWithServer(address, serverTxids)
        pendingPostsStore.cleanupExpired()
      }

      if (contents.length > 0) {
        // Ищем последний элемент с txid (это должен быть пост)
        // Используем extracted posts чтобы быть уверенным
        const lastPost = newPosts.length > 0 ? newPosts[newPosts.length - 1] : null

        // Или ищем в contents с конца
        let lastContentTxid = ''
        for (let i = contents.length - 1; i >= 0; i--) {
          const item = contents[i] as RawRepostPost
          if (item.txid) {
            lastContentTxid = item.txid
            break
          }
        }

        const newLastTxid = lastPost?.txid || lastContentTxid || ''
        const expectedCount = requestedTxid === '' ? initialLimit : pageSize

        // Если txid не изменился или пришло меньше чем ожидали - конец
        // Важно: contents может содержать профиль, поэтому сравниваем length с expectedCount
        // Но если постов вообще нет, то скорее всего конец
        if (newLastTxid && newLastTxid !== requestedTxid && contents.length >= expectedCount) {
          lastTxid.value = newLastTxid
          hasMore.value = true
        } else {
          hasMore.value = false
        }
      } else {
        hasMore.value = false
      }

      isLoadingMore.value = false
    },
    { immediate: true }
  )

  const loadMore = async () => {
    if (error.value || !lastTxid.value || isLoadingMore.value || !hasMore.value || isLoading.value)
      return

    isLoadingMore.value = true
    currentTxidForQuery.value = lastTxid.value
    // await refetch() - удалено, так как изменение currentTxidForQuery автоматически запускает запрос
  }

  /**
   * Перезагрузка ленты профиля С ГОЛОВЫ. Голый `refetch()` повторяет текущую
   * страницу N, поэтому подтверждённый по WS пост не появлялся до перезагрузки
   * страницы (S17).
   */
  const refreshFeed = async (): Promise<void> => {
    feedGeneration.value += 1
    isLoadingMore.value = false
    hasMore.value = true
    lastTxid.value = ''
    if (currentTxidForQuery.value !== '') {
      // Смена ключа сама запустит запрос головы.
      currentTxidForQuery.value = ''
      return
    }
    await refetch()
  }

  const setupIntersectionObserver = () => {
    if (intersectionObserver) {
      intersectionObserver.disconnect()
      intersectionObserver = null
    }
    triggerInZone = false

    const componentOrEl = loadMoreTrigger.value
    // Обработка случая, когда ref возвращает компонент, а не элемент
    const el = (componentOrEl as { $el?: Element } | null)?.$el ?? componentOrEl

    if (!el || !(el instanceof Element) || !hasMore.value) return

    intersectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          triggerInZone = entry.isIntersecting
          if (entry.isIntersecting && hasMore.value && !isLoadingMore.value && !isLoading.value) {
            loadMore()
          }
        })
      },
      {
        rootMargin: threshold === undefined ? prefetchMargin() : `${threshold}px 0px`,
        threshold: 0,
      }
    )
    intersectionObserver.observe(el)
  }

  onMounted(() => {
    nextTick(setupIntersectionObserver)
  })

  onBeforeUnmount(() => {
    feedGeneration.value++
    if (intersectionObserver) {
      intersectionObserver.disconnect()
    }
    if (recheckTimer) clearTimeout(recheckTimer)
  })

  watch([loadMoreTrigger, hasMore], () => {
    nextTick(setupIntersectionObserver)
  })

  // Наблюдатель сообщает только о входе в зону и выходе из неё: короткая
  // страница оставляет триггер в зоне, и без проверки после показа лента
  // встала бы.
  watch(
    () => isLoading.value || isLoadingMore.value,
    (busy) => {
      if (busy) return
      if (recheckTimer) clearTimeout(recheckTimer)
      recheckTimer = setTimeout(() => {
        recheckTimer = null
        if (triggerInZone) void loadMore()
      }, RECHECK_AFTER_PAGE_MS)
    }
  )

  // Свой пост попал в блок (pending-posts-store узнаёт от общего трекера) —
  // перезагрузить ленту с головы, чтобы он пришёл настоящим. Индекс ноды бывает
  // на шаг позади блока: пока пост не пришёл, пробуем ещё раз через 15 секунд,
  // две минуты. Всё это время он виден без пометки «не опубликовано».
  // Функция, не computed: окно в две минуты считается от текущего времени.
  const confirmedNotInFeed = (): string[] =>
    isOwnFeed.value
      ? pendingPostsStore
          .getPendingForAddress(address)
          .filter((p) => p.confirmedAt && Date.now() - p.confirmedAt < CONFIRMED_RETRY_WINDOW_MS)
          .map((p) => p.id)
      : []
  let confirmedRetry: ReturnType<typeof setTimeout> | null = null
  const stopConfirmedRetry = () => {
    if (confirmedRetry) clearTimeout(confirmedRetry)
    confirmedRetry = null
  }
  watch(
    () => confirmedNotInFeed().join(','),
    (now, before) => {
      stopConfirmedRetry()
      if (!now) return
      const known = new Set(before ? before.split(',') : [])
      if (now.split(',').some((id) => !known.has(id))) void refreshFeed()
      confirmedRetry = setTimeout(function retry() {
        confirmedRetry = null
        if (!confirmedNotInFeed().length) return
        void refreshFeed()
        confirmedRetry = setTimeout(retry, CONFIRMED_RETRY_MS)
      }, CONFIRMED_RETRY_MS)
    }
  )
  onBeforeUnmount(stopConfirmedRetry)

  // Оптимистичные посты автора — поверх ленты, только в своём профиле.
  const pendingAdapted = computed<AdaptedPost[]>(() => {
    if (!isOwnFeed.value) return []
    return pendingPostsStore
      .getPendingForAddress(address)
      .map((p) => pendingPostToAdapted(p, myAuthor.value))
  })

  // Финальная лента: pending сверху; дедуп на случай гонки (реальный пост уже
  // пришёл, а pending ещё не снят) — по txid.
  const mergedPosts = computed<AdaptedPost[]>(() => {
    if (!isOwnFeed.value || pendingAdapted.value.length === 0) return allPosts.value
    const realTxids = new Set(allPosts.value.map((p) => p.txid).filter(Boolean))
    const pend = pendingAdapted.value.filter((p) => !p.txid || !realTxids.has(p.txid))
    return [...pend, ...allPosts.value]
  })

  return {
    allPosts: mergedPosts,
    userProfile: computed(() => userProfile.value),
    isLoading,
    isLoadingMore: computed(() => isLoadingMore.value),
    error,
    hasMore: computed(() => hasMore.value),
    loadMoreTrigger,
    loadMore,
    /** Перезагрузка с головы (кнопка «Обновить», подтверждение по WS) */
    refetch: refreshFeed,
  }
}
