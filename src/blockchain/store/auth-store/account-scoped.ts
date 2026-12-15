/**
 * Пер-аккаунтное состояние в памяти — одна точка сброса при входе, смене и
 * выходе (X9, V32). Раньше `switchAccount`/`signIn` не трогали relations
 * (гард `isInitialized`), pending-посты/комментарии/оценки, posts-store — и
 * аккаунт B видел подписки, блок-лист и pending-элементы A, а `poll()`
 * слал `getpagescores(postIds_A, B)`.
 *
 * Динамические импорты — сторы импортируют `useAuthStore`, статический импорт
 * замкнул бы цикл. Порядок фиксирован: сначала останавливаем то, что ходит в
 * сеть (pending-оценки, уведомления), потом чистим кэши.
 */

export async function resetAccountScopedStores(address?: string | null): Promise<void> {
  const [
    { usePendingRatingsStore },
    { useHeldRatingsStore },
    { useNotificationsStore },
    { useUserRelationsStore },
    { usePendingPostsStore },
    { useCommentsStore },
    { usePostsStore },
    { useSearchStore },
    { useNotificationSettingsStore },
    { usePaidSubscriptionsStore },
    { usePinnedPostsStore },
    { useCollectionsStore },
    { useMediaLibraryStore },
    { useVideoUploadsStore },
  ] = await Promise.all([
    import('@/stores/pending-ratings-store'),
    import('@/stores/held-ratings-store'),
    import('@/stores/notifications-store'),
    import('@/stores/user-relations-store'),
    import('@/stores/pending-posts-store'),
    import('@/stores/comments-store'),
    import('@/stores/posts-store'),
    import('@/stores/search-store'),
    import('@/stores/notification-settings-store'),
    import('@/stores/paid-subscriptions-store'),
    import('@/stores/pinned-posts-store'),
    import('@/stores/collections-store'),
    import('@/stores/media-library-store'),
    import('@/stores/video-uploads-store'),
  ])
  usePendingRatingsStore().reset()
  // Оценки, которые ещё можно отменить: записаны на устройстве за своим аккаунтом.
  useHeldRatingsStore().reset()
  // Уведомления нового аккаунта наблюдатель адреса в main.ts начинает грузить
  // раньше этого сброса, а импорты выше в сборке для разработки идут по сети.
  // Сброс стирал готовый список: значок колокольчика пропадал до следующего
  // опроса, до 30 секунд. Чистим только чужие — прежнего аккаунта.
  const notifications = useNotificationsStore()
  if (!address || notifications.initedForAddress !== address) notifications.reset()
  useUserRelationsStore().reset()
  usePendingPostsStore().reset()
  // Посты нового аккаунта, ждущие блока, — с прошлого запуска (localStorage).
  usePendingPostsStore().init(address ?? null)
  useCommentsStore().reset()
  // Адаптированные посты несут per-user поля (`myVal`, liked/shared) — после
  // смены аккаунта их значения принадлежат прежнему пользователю.
  usePostsStore().clearPosts()
  // История поиска и фильтры уведомлений — per-account (N25/Р5): память чистим,
  // следующий ensureLoaded/load поднимет данные нового владельца.
  useSearchStore().reset()
  // Наблюдатель адреса мог уже получить фильтры нового владельца.
  const settings = useNotificationSettingsStore()
  if (!address || settings.owner !== address) settings.$reset()
  // Платежи за подписки и своя цена — данные аккаунта.
  usePaidSubscriptionsStore().reset()
  // Своё закрепление поста, ещё не подтверждённое сетью, — тоже.
  usePinnedPostsStore().reset()
  // Коллекции, ждущие блока, и личные списки видео и аудио — свои у аккаунта.
  useCollectionsStore().reset()
  useCollectionsStore().attach(address ?? null)
  useMediaLibraryStore().reset()
  if (address) useMediaLibraryStore().attach(address)
  // Загрузки видео прежнего аккаунта идут его ключами, но новому не видны.
  // Выход стирает все аккаунты устройства — и их загрузки.
  if (address) useVideoUploadsStore().attach(address)
  else useVideoUploadsStore().forgetAccount(null)
  // Блок-лист и подписки нового аккаунта — сразу: карточки ленты, стоящие на
  // экране, их не перезапросят, и до смены страницы лента показывала посты
  // заблокированных, а кнопки — чужие подписки.
  if (address) void useUserRelationsStore().init()
  // Уведомления нового аккаунта — тоже сразу, если наблюдатель адреса ещё не
  // начал: после сброса он их сам не перезапросит.
  if (address) void notifications.init()
}
