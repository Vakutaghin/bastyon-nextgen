import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { Bookmark, Clock3, Flame, Search, Sparkles } from '@lucide/vue'
import { useMediaFeed } from '@/composables/use-media-feed'
import { toQueueItem } from '@/services/media/media-post'
import { useLibrary, type Film } from './use-library'

export const tabs = [
  { id: 'best', icon: Flame },
  { id: 'fresh', icon: Sparkles },
  { id: 'search', icon: Search },
  { id: 'saved', icon: Bookmark },
  { id: 'history', icon: Clock3 },
] as const
type Tab = (typeof tabs)[number]['id']
export const columns = 4

export function useTv() {
  const tab = ref<Tab>('best')
  const search = ref('')
  const query = ref('')
  const playing = ref<Film | null>(null)
  const { ids, toggle, history, saved, watched, clear } = useLibrary()
  const remote = computed(() => tab.value !== 'saved' && tab.value !== 'history')
  const source = computed(() =>
    tab.value === 'fresh' || tab.value === 'search' ? tab.value : 'best'
  )
  const enabled = computed(() => remote.value && (tab.value !== 'search' || !!query.value))
  const feed = useMediaFeed({ type: 'video', source, query, enabled })
  const films = computed<Film[]>(() => {
    if (tab.value === 'saved') return saved.value
    if (tab.value === 'history') return history.value
    return feed.posts.value.flatMap((post) => {
      const film = toQueueItem(post, feed.info.value.get(post.videoUrl ?? ''))
      return film ? [film] : []
    })
  })
  const hero = computed(() =>
    tab.value === 'best' || tab.value === 'fresh' ? films.value[0] : undefined
  )
  const grid = computed(() => (hero.value ? films.value.slice(1) : films.value))
  const { loading, error, hasMore, loadMore, reload } = feed
  const emptyKey = computed(() =>
    tab.value === 'saved' ? 'tv.noSaved' : tab.value === 'history' ? 'tv.noHistory' : 'tv.empty'
  )
  const activeNav = () => document.querySelector<HTMLElement>('[aria-current="page"]')
  const focus = (el?: HTMLElement | null) => {
    el?.focus({ preventScroll: true })
    if (!el) return
    const row = Number(el.dataset.row)
    const scroller = document.querySelector<HTMLElement>('.catalog')
    if (!scroller) return
    if (row < 2) scroller.scrollTop = 0
    else el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  function choose(id: Tab) {
    waitForFirst = false
    if (id !== tab.value) {
      tab.value = id
      query.value = ''
      search.value = ''
    }
    void nextTick(() => focus(id === 'search' ? document.querySelector('input') : activeNav()))
  }
  let waitForFirst = true
  watch([loading, films], () => {
    if (waitForFirst && films.value.length) {
      waitForFirst = false
      void nextTick(() => focus(document.querySelector<HTMLElement>('[data-first]')))
    }
  })
  function submit() {
    const value = search.value.trim()
    if (!value) return
    waitForFirst = true
    if (value === query.value) reload()
    else query.value = value
    document.querySelector('input')?.blur()
    focus(activeNav())
  }
  let previous: HTMLElement | null = null
  function play(film: Film) {
    previous = document.activeElement as HTMLElement
    playing.value = film
  }
  function close() {
    playing.value = null
    void nextTick(() =>
      focus(previous?.isConnected && previous.dataset.row ? previous : activeNav())
    )
  }
  function back(event: Event) {
    if (playing.value) close()
    else if (tab.value !== 'best') choose('best')
    else if (document.activeElement !== activeNav()) focus(activeNav())
    else return
    event.preventDefault()
  }
  function navigate(event: KeyboardEvent) {
    if (
      event.key === 'Escape' ||
      (event.key === 'Backspace' && !(event.target instanceof HTMLInputElement))
    )
      return back(event)
    if (playing.value || !event.key.startsWith('Arrow')) return
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
    if (horizontal && event.target instanceof HTMLInputElement) return
    event.preventDefault()
    waitForFirst = false
    const current = document.activeElement as HTMLElement
    if (!current?.dataset.row) return focus(activeNav())
    const row = Number(current.dataset.row)
    const cells = (n: number) =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-row="' + n + '"]'))
    const index = cells(row).indexOf(current)
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
    if (horizontal) return focus(cells(row)[index + step])
    const rows = [
      ...new Set(
        Array.from(document.querySelectorAll<HTMLElement>('[data-row]'), (el) =>
          Number(el.dataset.row)
        )
      ),
    ]
    const next = rows[rows.indexOf(row) + step]
    if (next === undefined) return
    if (next === 0) return focus(activeNav())
    const targets = cells(next)
    focus(targets[Math.min(row === 0 ? 0 : index, targets.length - 1)])
  }
  async function more() {
    const start = grid.value.length
    await loadMore()
    await nextTick()
    if (!playing.value && !document.activeElement?.matches('[data-row]'))
      focus(
        document.querySelectorAll<HTMLElement>('.card')[start] ??
          document.querySelector<HTMLElement>('.more') ??
          activeNav()
      )
  }
  function clearHistory() {
    clear()
    focus(activeNav())
  }
  onMounted(() => {
    focus(activeNav())
    window.addEventListener('keydown', navigate, true)
    window.addEventListener('tv-back', back)
  })
  onUnmounted(() => {
    window.removeEventListener('keydown', navigate, true)
    window.removeEventListener('tv-back', back)
  })
  return {
    tab,
    search,
    query,
    choose,
    submit,
    playing,
    play,
    close,
    watched,
    clearHistory,
    toggle,
    ids,
    hero,
    grid,
    enabled,
    loading,
    error,
    hasMore,
    more,
    emptyKey,
  }
}
