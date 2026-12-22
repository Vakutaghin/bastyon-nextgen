import { computed, nextTick, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePaidSubscriptionsStore } from '@/stores/paid-subscriptions-store'
import { postVisibilityOf } from '@/helpers/content/post-visibility'
import { formatDayLabel } from '@/helpers/common/date-formatter'
import type { AdaptedPost } from '@/types/adapted-post'
import { postTime } from '@/features/messenger/lib/channels'
import { useChannelFeed } from './use-channel-feed'
export function useChannelRoom(props: { address: string }) {
  const { t } = useI18n()

  const { posts, isLoading, isLoadingOlder, hasOlder, failed, seenAtOpen, loadOlder, retry } =
    useChannelFeed(props.address)

  interface Item {
    key: string
    day?: string
    isNew?: boolean
    post?: AdaptedPost
  }

  /** Посты с подписями дней и чертой «Новые публикации» перед первым непрочитанным. */
  const items = computed<Item[]>(() => {
    const out: Item[] = []
    let lastDay = ''
    let newShown = false
    for (const post of posts.value) {
      const time = postTime(post)
      const day = new Date(time).toDateString()
      if (day !== lastDay) {
        out.push({ key: `day-${day}`, day: formatDayLabel(time) })
        lastDay = day
      }
      if (!newShown && seenAtOpen > 0 && time > seenAtOpen) {
        out.push({ key: 'new', isNew: true })
        newShown = true
      }
      out.push({ key: post.txid || String(post.id), post })
    }
    return out
  })

  // --- Прокрутка: открываемся на новом, старое — вверх ---

  const feedRef = useTemplateRef<HTMLElement | { $el?: HTMLElement }>('feedRef')
  const feedEl = (): HTMLElement | null => {
    const r = feedRef.value
    return r instanceof HTMLElement ? r : (r?.$el ?? null)
  }

  /** У нижнего края: новые посты прокручивают ленту к себе. */
  let atBottom = true
  const NEAR = 120

  function onScroll(): void {
    const el = feedEl()
    if (!el) return
    atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR
    if (el.scrollTop < 200) void loadOlderKeepingPlace()
  }

  /** Старые посты встают сверху, а видимое остаётся на месте. */
  async function loadOlderKeepingPlace(): Promise<void> {
    const el = feedEl()
    if (!el || isLoadingOlder.value || !hasOlder.value) return
    const height = el.scrollHeight
    const top = el.scrollTop
    await loadOlder()
    await nextTick()
    el.scrollTop = top + (el.scrollHeight - height)
  }

  /** Первый показ: к черте «Новые публикации», без неё — вниз, к свежему. */
  async function scrollToStart(): Promise<void> {
    await nextTick()
    const el = feedEl()
    if (!el) return
    const divider = el.querySelector<HTMLElement>('.new-divider')
    el.scrollTop = divider
      ? el.scrollTop + divider.getBoundingClientRect().top - el.getBoundingClientRect().top - 8
      : el.scrollHeight
    atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR
    // Лента короче окна — сразу подгружаем раньшие посты.
    if (el.scrollHeight <= el.clientHeight + 100) void loadOlderKeepingPlace()
  }

  const stopFirst = watch(isLoading, (loading) => {
    if (loading) return
    stopFirst()
    void scrollToStart()
  })

  // Новый пост пришёл, пока канал открыт.
  watch(
    () => posts.value[posts.value.length - 1]?.txid,
    async (txid, prev) => {
      if (!prev || txid === prev || !atBottom) return
      await nextTick()
      const el = feedEl()
      if (el) el.scrollTop = el.scrollHeight
    }
  )

  // Платные посты открыты тем, кто платит, — узнаём цену и свои оплаты, как в ленте.
  const paidSubscriptions = usePaidSubscriptionsStore()
  watch(
    () => posts.value.some((p) => postVisibilityOf(p.settings?.f) === 'paid'),
    (hasPaid) => {
      if (!hasPaid) return
      void paidSubscriptions.ensurePrice(props.address)
      void paidSubscriptions.ensureMyPayments()
    },
    { immediate: true }
  )

  return {
    t,
    posts,
    items,
    isLoading,
    isLoadingOlder,
    hasOlder,
    failed,
    retry,

    onScroll,
    loadOlderKeepingPlace,
  }
}
