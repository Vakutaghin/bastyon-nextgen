// Подгрузка при прокрутке: элемент-метка в конце списка показался — следующая
// страница. Метка может быть компонентом (styled) — берём его $el.

import { watch, type Ref } from 'vue'

/** За сколько экранов до конца списка просить следующую страницу. */
export const PREFETCH_SCREENS = 3

/**
 * Отступ наблюдателя догрузки. Страница от ноды идёт секунду-другую, а через
 * Tor дольше. С запасом в экран листающий упирался в конец ленты и ждал.
 */
export function prefetchMargin(): string {
  const height = typeof window !== 'undefined' ? window.innerHeight : 1000
  return `${Math.round(height * PREFETCH_SCREENS)}px 0px`
}

export type SentinelRef = Ref<{ $el?: HTMLElement } | HTMLElement | null>

export function useLoadMoreSentinel(
  sentinel: SentinelRef,
  onVisible: () => void,
  rootMargin?: string
): () => void {
  let inZone = false
  watch(
    sentinel,
    (raw, _, onCleanup) => {
      const el = raw instanceof HTMLElement ? raw : (raw?.$el ?? null)
      if (!el || typeof IntersectionObserver === 'undefined') return
      let active = true
      const observer = new IntersectionObserver(
        (records) => {
          if (!active || !records.length) return
          inZone = records[records.length - 1]!.isIntersecting
          if (records.some((r) => r.isIntersecting)) onVisible()
        },
        { rootMargin: rootMargin ?? prefetchMargin() }
      )
      observer.observe(el)
      onCleanup(() => {
        active = false
        inZone = false
        observer.disconnect()
      })
    },
    { immediate: true, flush: 'post' }
  )

  // После короткой страницы метка может остаться в зоне без нового события.
  return () => {
    if (inZone) onVisible()
  }
}
