import { computed, useTemplateRef, watch } from 'vue'
import { useAuthStore } from '@/blockchain'
import { useMediaSection } from '@/features/media/use-media-section'
import { useMediaList } from '@/features/media/use-media-list'
import type { MediaType } from '@/services/media/media-post'

export function useCatalog(kind: MediaType) {
  const section = useMediaSection(kind)
  const { feed, playable, feedSource, view, query, draft, submitSearch } = section
  const nav = useTemplateRef<HTMLElement>('catalogTabs')
  watch(
    [nav, section.tab, query],
    ([el], _, cleanup) => {
      if (!el) return
      const active = el.querySelector('.selected')
      if (!active) return
      function reveal() {
        if (!el || !active) return
        const outer = el.getBoundingClientRect()
        const inner = active.getBoundingClientRect()
        if (inner.left < outer.left || inner.right > outer.right)
          el.scrollLeft += (inner.left + inner.right - outer.left - outer.right) / 2
      }
      reveal()
      const observer = new ResizeObserver(reveal)
      observer.observe(el)
      observer.observe(active)
      cleanup(() => observer.disconnect())
    },
    { flush: 'post' }
  )
  const auth = useAuthStore()
  const { startList } = useMediaList({
    get posts() {
      return playable.value
    },
    get info() {
      return feed.info.value
    },
    get source() {
      return feedSource.value
    },
  })
  const shown = computed(() => (view.value === 'posts' ? feed.posts.value : playable.value))
  function clear() {
    draft.value = ''
    if (query.value) submitSearch()
  }
  return {
    ...section,
    ...feed,
    startList,
    auth,
    shown,
    clear,
  }
}
