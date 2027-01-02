import { computed, ref } from 'vue'
import { parsePeerTubeUrl } from '@/helpers/api/peertube-parser'
import type { QueueItem } from '@/stores/playback-queue-store'

// TV is a separate guest application. Never store account material or post bodies.
export type Film = Pick<QueueItem, 'id' | 'url' | 'artist' | 'title' | 'cover' | 'duration'>
export function useLibrary() {
  function shelf(key: string) {
    const read = (): Film[] => {
      try {
        const items = JSON.parse(localStorage.getItem(key) ?? '[]')
        return Array.isArray(items)
          ? items
              .filter(
                (x) =>
                  typeof x?.url === 'string' && parsePeerTubeUrl(x.url) && typeof x.id === 'string'
              )
              .slice(0, 100)
          : []
      } catch {
        return []
      }
    }
    const items = ref(read())
    function update(next: Film[]) {
      items.value = next
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        /* Keep the session usable on a full device. */
      }
    }
    function insert(film: Film) {
      const { id, url, title, artist, cover, duration } = film
      update(
        [
          { id, url, title, artist, cover, duration },
          ...items.value.filter((x) => x.id !== id),
        ].slice(0, 100)
      )
    }
    return { items, insert, update }
  }
  const saved = shelf('bastyon-tv-favorites')
  const history = shelf('bastyon-tv-history')
  const ids = computed(() => new Set(saved.items.value.map((x) => x.id)))
  function toggle(film: Film) {
    if (ids.value.has(film.id)) saved.update(saved.items.value.filter((x) => x.id !== film.id))
    else saved.insert(film)
  }
  return {
    saved: saved.items,
    history: history.items,
    watched: history.insert,
    clear: () => history.update([]),
    ids,
    toggle,
  }
}
