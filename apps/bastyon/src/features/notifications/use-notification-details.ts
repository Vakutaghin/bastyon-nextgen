import { ref, computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotificationsStore } from '@/stores/notifications-store'
import type { NotificationItem } from '@/stores/notifications-store'
import { isLowRatingValue } from '@/stores/notification-filtering'
import { userAvatar, userName } from '@/services/user-names'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import { avatarSource, rememberThumb } from '@/services/avatar-thumbs'
import { trimText, COMMENT_PREVIEW_LIMIT, POST_REF_PREVIEW_LIMIT } from './notification-formatter'
import { formatTimeCompact } from '@/helpers/common/date-formatter'

export function useNotificationDetails(previewLimit = () => COMMENT_PREVIEW_LIMIT) {
  const { t } = useI18n()
  const notificationsStore = useNotificationsStore()
  const expandedIds = ref(new Set<string>())
  // Read-pointer (P2-8): «прочитано до» двигается только по явному открытию
  // выпадашки, а не на head сети при каждом фоновом опросе.
  const readBlock = computed(() => notificationsStore.readBlock)

  function formatTime(n: NotificationItem): string {
    return formatTimeCompact(n.time)
  }

  /** Прочитано = `nblock` уведомления ниже read-pointer последнего явного просмотра. */
  function isSeen(item: NotificationItem): boolean {
    return (item.nblock ?? 0) <= readBlock.value
  }

  function enrichmentFor(item: NotificationItem) {
    return notificationsStore.getEnrichment(item)
  }

  function getDisplayName(item: NotificationItem): string {
    // Награду из лотереи присылает сеть, а не человек.
    if (item.mesType === 'win') return 'Bastyon'
    const e = enrichmentFor(item)
    const name = e.from?.name?.trim()
    if (name) return name
    // Профиль не догрузился: общий сервис имён спросит лёгкий профиль ещё раз
    // (с повторами) и подставит ник, когда он придёт, — а пока короткий адрес.
    const addr = item.from ?? e.from?.address
    if (addr) return userName(addr, e.from)
    return t('header.someone')
  }

  function getInitial(item: NotificationItem): string {
    return getDisplayName(item).charAt(0).toUpperCase()
  }

  /** Загруженные картинки аватаров — без пульсации; битые — буквой. */
  const loadedAvatars = reactive(new Set<string>())
  const brokenAvatars = reactive(new Set<string>())

  function avatarOf(item: NotificationItem): string | null {
    const from = enrichmentFor(item).from
    const url =
      resolveImageUrl(from?.avatar) ?? userAvatar(item.from ?? from?.address ?? null) ?? null
    return url && !brokenAvatars.has(url) ? url : null
  }

  /** Что показать: превью с устройства или картинку; пока превью читается — ничего. */
  function avatarSrcOf(item: NotificationItem): string | undefined {
    return avatarSource(avatarOf(item), 28).src
  }

  function onAvatarLoad(item: NotificationItem, e: Event): void {
    const url = avatarOf(item)
    if (!url) return
    loadedAvatars.add(url)
    rememberThumb(url, e.target)
  }

  function getActionLine(item: NotificationItem): string {
    switch (item.mesType) {
      case 'upvoteShare':
        return isLowRatingValue(item.upvoteVal)
          ? t('header.actionLowRating')
          : t('header.actionRated')
      case 'comment':
        return t('header.actionCommented')
      case 'answer':
        return t('header.actionAnswered')
      case 'subscribe':
        return t('header.actionSubscribed')
      case 'subscribePrivate':
        return t('header.actionSubscribedPrivate')
      case 'unsubscribe':
        return t('header.actionUnsubscribed')
      case 'upvoteComment':
        return (item.upvoteVal ?? 0) < 0
          ? t('header.actionDislikedComment')
          : t('header.actionLikedComment')
      case 'repost':
        return t('header.actionReposted')
      case 'postfromprivate':
        return t('header.actionPosted')
      case 'boost':
        return t('header.actionBoosted')
      case 'transaction':
        return t('header.actionSentCoins')
      case 'donation':
        return t('header.actionSentTip')
      case 'paidSubscription':
        return t('header.actionPaidSubscription')
      case 'win':
        return t('header.actionWin')
      case 'userInfo':
        return t('header.actionUpdatedProfile')
      default:
        // item.title — i18n-ключ заголовка (см. notifications-mappers).
        return item.title ? t(item.title) : ''
    }
  }

  function getCommentText(item: NotificationItem): string {
    return enrichmentFor(item).comment?.message ?? ''
  }

  function isCommentLong(item: NotificationItem): boolean {
    return getCommentText(item).length > previewLimit()
  }

  function getCommentDisplay(item: NotificationItem): string {
    const txt = getCommentText(item)
    if (!txt) return ''
    if (expandedIds.value.has(item.id)) return txt
    if (txt.length <= previewLimit()) return txt
    return trimText(txt, previewLimit())
  }

  function isExpanded(id: string): boolean {
    return expandedIds.value.has(id)
  }

  function toggleExpand(id: string): void {
    const next = new Set(expandedIds.value)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    expandedIds.value = next
  }

  function getPostCaption(item: NotificationItem): string {
    const e = enrichmentFor(item)
    const cap = e.post?.caption?.trim()
    if (cap) return trimText(cap, POST_REF_PREVIEW_LIMIT)
    const msg = e.post?.message?.trim()
    if (msg) return trimText(msg, POST_REF_PREVIEW_LIMIT)
    return ''
  }

  function hasPreview(item: NotificationItem): boolean {
    if (item.description) return true
    if (item.type === 'rating' && item.upvoteVal != null) return true
    if (getCommentText(item)) return true
    if (getPostCaption(item)) return true
    return false
  }

  function getRatingDisplay(item: NotificationItem): { label: string; positive: boolean } {
    // Оценка комментария — лайк или дизлайк, а не звёзды.
    if (item.mesType === 'upvoteComment') {
      const liked = (item.upvoteVal ?? 0) > 0
      return { label: liked ? '👍' : '👎', positive: liked }
    }
    // upvoteVal — звёзды 1..5. Низкая оценка (<= 2) показывается словами, как в
    // legacy; раньше «низкой» считалась только отрицательная, которой не бывает.
    const v = item.upvoteVal ?? 0
    if (!isLowRatingValue(item.upvoteVal) && v > 0) {
      const stars = Math.max(1, Math.min(5, Math.round(v)))
      return { label: '★'.repeat(stars) + '☆'.repeat(5 - stars), positive: true }
    }
    const stars = Math.max(1, Math.min(5, Math.round(v)))
    return {
      label: `${t('header.lowRating')} · ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}`,
      positive: false,
    }
  }

  /** Кто это сделал — адрес для перехода в профиль; у награды сети его нет. */
  function actorAddress(item: NotificationItem): string | undefined {
    if (item.mesType === 'win') return undefined
    return item.from ?? item.fromSnapshot?.address
  }

  return {
    formatTime,
    isSeen,
    getDisplayName,
    getInitial,
    loadedAvatars,
    brokenAvatars,
    avatarOf,
    avatarSrcOf,
    onAvatarLoad,
    getActionLine,
    getCommentText,
    isCommentLong,
    getCommentDisplay,
    isExpanded,
    toggleExpand,
    getPostCaption,
    hasPreview,
    getRatingDisplay,
    actorAddress,
  }
}
