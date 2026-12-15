import { computed, ref, watch, onScopeDispose } from 'vue'
import { useNotificationsStore } from '@/stores/notifications-store'
import {
  NOTIFICATION_CATEGORIES,
  countByCategory,
  notificationCategory,
  type NotificationCategory,
} from '@/stores/notification-categories'
/** Сколько показывать за раз; «Показать ещё» — следующие столько же. */
const PAGE_SIZE = 20

/** Подписи разделов в ряду фильтров. */
export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  comments: 'header.filterComments',
  ratings: 'header.filterRatings',
  subscribers: 'header.filterSubscribers',
  coins: 'header.filterCoins',
  posts: 'header.filterPosts',
}

/** Кнопка в шапке скрывает то, что сейчас в списке, — и подписана этим разделом. */
export const HIDE_LABELS: Record<'all' | NotificationCategory, string> = {
  all: 'header.hideAll',
  comments: 'header.hideComments',
  ratings: 'header.hideRatings',
  subscribers: 'header.hideSubscribers',
  coins: 'header.hideCoins',
  posts: 'header.hidePosts',
}

export function useNotificationList(visible: () => boolean) {
  const notificationsStore = useNotificationsStore()
  /** «Все» или один раздел: комментарии, оценки, подписчики, PKOIN, посты. */
  const filter = ref<'all' | NotificationCategory>('all')
  const limit = ref(PAGE_SIZE)

  const source = computed(() =>
    filter.value === 'all'
      ? notificationsStore.list
      : notificationsStore.list.filter((item) => notificationCategory(item) === filter.value)
  )
  const list = computed(() => source.value.slice(0, limit.value))
  const countsByCategory = computed(() => countByCategory(notificationsStore.list))
  const unreadByCategory = computed(() => countByCategory(notificationsStore.unreadList))
  /** Разделы, где есть уведомления; выбранный — даже если его очистили. */
  const shownCategories = computed(() =>
    NOTIFICATION_CATEGORIES.filter(
      (category) => countsByCategory.value[category] > 0 || filter.value === category
    )
  )
  const isLoading = computed(() => notificationsStore.loading)
  const isEnriching = computed(() => notificationsStore.enriching)

  function setFilter(next: 'all' | NotificationCategory): void {
    filter.value = next
    limit.value = PAGE_SIZE
  }

  function showMore(): void {
    limit.value += PAGE_SIZE
  }

  // Закрыли список — в следующий раз он снова с начала.
  watch(visible, (open) => {
    if (!open) limit.value = PAGE_SIZE
  })

  // Имена, тексты и посты догружаются, пока список открыт: и при открытии, и
  // когда уведомления пришли уже при открытом (первая загрузка, новое событие).
  // Раньше только при открытии, и пришедшие позже оставались с адресами.
  // Потом — ответили ли вы на показанные комментарии: для этого нужна их ветка.
  // Сразу при появлении: список рисуется, когда его впервые открыли, и
  // уведомления, пришедшие до этого, иначе оставались с адресами.
  watch(
    () => (visible() ? list.value.map((i) => i.id).join(',') : ''),
    (ids) => {
      if (!ids) return
      const shown = list.value
      const session = notificationsStore.session
      void notificationsStore.enrichVisible(shown).then(() => {
        if (session === notificationsStore.session && visible())
          return notificationsStore.checkAnswered(shown)
      })
    },
    { immediate: true }
  )
  // Оценки комментариев: при открытии списка — заново, дальше — раз в минуту и
  // для показанных позже. Счётчики меняют другие люди, и вчерашние обманывали бы.
  const SCORES_REFRESH_MS = 60_000
  let scoresTimer: ReturnType<typeof setInterval> | null = null

  function stopScores(): void {
    if (scoresTimer) clearInterval(scoresTimer)
    scoresTimer = null
  }

  watch(
    visible,
    (open) => {
      stopScores()
      if (!open) return
      void notificationsStore.loadCommentScores(list.value, true)
      scoresTimer = setInterval(
        () => void notificationsStore.loadCommentScores(list.value, true),
        SCORES_REFRESH_MS
      )
    },
    { immediate: true }
  )
  watch(
    () => (visible() ? list.value.map((i) => i.id).join(',') : ''),
    (ids) => {
      if (ids) void notificationsStore.loadCommentScores(list.value)
    }
  )
  onScopeDispose(stopScores)

  /** «Убрать все» — весь список; с выбранным разделом кнопка «Убрать» — только его. */
  function onClearAll(): void {
    notificationsStore.hideAllNotifications(source.value.map((n) => n.id))
  }

  return {
    filter,
    source,
    list,
    unreadByCategory,
    shownCategories,
    isLoading,
    isEnriching,
    setFilter,
    showMore,
    onClearAll,
  }
}
