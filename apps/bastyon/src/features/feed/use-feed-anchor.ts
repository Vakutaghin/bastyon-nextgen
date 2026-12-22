import { nextTick, watch, type Ref } from 'vue'
import type { AdaptedPost } from '@/types/adapted-post'

export function useFeedAnchor(feedRootRef: Ref<HTMLElement | null>, allPosts: Ref<AdaptedPost[]>) {
  // Новый пост встал наверх («Новые посты сразу»): того, кто читает ниже, не
  // сдвигаем — карточка у него перед глазами остаётся на месте. Chromium и
  // Firefox держат её сами (overflow-anchor), а в WebKit — в приложении на
  // macOS и iOS — такой привязки нет, и карточку уносило на высоту нового
  // поста. Там держим сами PIN_FRAMES кадров: новая карточка дорастает и после
  // вставки (стили, картинки). Мгновенно — scroll-behavior: smooth из style.css
  // растянул бы поправку в рывок. Прокрутил человек сам — отпускаем. Наверху
  // ленты не держим — там новый пост и должен показаться.
  const NATIVE_SCROLL_ANCHORING =
    typeof window !== 'undefined' && window.CSS?.supports?.('overflow-anchor', 'auto') === true
  const PIN_FRAMES = 60
  watch(
    () => allPosts.value[0]?.id,
    (head, prev) => {
      if (NATIVE_SCROLL_ANCHORING || typeof window === 'undefined') return
      if (prev === undefined || head === prev || window.scrollY < 1) return
      if (!allPosts.value.some((p) => p.id === prev)) return
      const anchor = firstVisibleCard()
      if (!anchor) return
      // Где карточка сейчас, до вставки, — туда её и вернём.
      const top = anchor.getBoundingClientRect().top
      void nextTick(() => pinCard(anchor, top))
    },
    { flush: 'pre' }
  )

  /** Держать карточку на месте `top` (px от верха окна), пока лента над ней дорастает. */
  function pinCard(card: Element, top: number): void {
    let expected = window.scrollY
    let frames = 0
    const hold = (): void => {
      if (Math.abs(window.scrollY - expected) >= 1 || !card.isConnected) return
      const shift = card.getBoundingClientRect().top - top
      if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' })
      expected = window.scrollY
      if (++frames < PIN_FRAMES) requestAnimationFrame(hold)
    }
    hold()
  }

  /** Первая карточка, видная на экране, — по ней держим прокрутку. */
  function firstVisibleCard(): Element | null {
    const el = feedRootRef.value
    if (!el) return null
    for (const card of el.querySelectorAll('.post-card')) {
      if (card.getBoundingClientRect().bottom > 0) return card
    }
    return null
  }
}
