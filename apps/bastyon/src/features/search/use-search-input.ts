import { computed, ref, watch, onMounted, onScopeDispose } from 'vue'
import { useRouter } from 'vue-router'
import { useSearchStore } from '@/stores/search-store'
import { sanitizeSearchQuery } from '@/services/search-service'
import {
  ensureUserResolverLoaded,
  resolveNameLocal,
  resolveNameRemote,
} from '@/services/user-resolver'
import { parseBastyonInput } from '@/services/bastyon-input-link'
import { parseIpfsInput, type IpfsInput } from '@/helpers/ipfs/ipfs-link'
import { openIpfsViewer } from '@/composables/use-ipfs-links'

export const SEARCH_MAX_LENGTH = 100
function suggestion(raw: string) {
  if (parseIpfsInput(raw) || /^(?:ipfs|ipns):|#key=/i.test(raw.trim()) || parseBastyonInput(raw))
    return ''
  return sanitizeSearchQuery(raw)
}
export function useSearchInput(
  close: () => void,
  openLink: (link: IpfsInput) => void = (link) =>
    void openIpfsViewer(link.target, link.secret, link.size)
) {
  const DEBOUNCE_MS = 450

  // «Hot-стопы»: символы, которые сигнализируют о завершении слова.
  // В оригинале их ввод не сдвигает debounce-таймер (mobilesearch/index.js:139),
  // фактически — позволяет уже стоящему таймеру выстрелить. Здесь
  // реализуем эквивалентный эффект: при вводе hot-stop сразу обновляем
  // `debouncedQuery`, не дожидаясь окончания DEBOUNCE_MS.
  const HOT_STOP_RE = /^[,.!?;:() ]$/

  const router = useRouter()
  const searchStore = useSearchStore()

  const searchQuery = computed<string>({
    get: () => searchStore.query,
    set: (value) => searchStore.setQuery(value),
  })

  const normalized = computed(() => suggestion(searchQuery.value))
  const debouncedQuery = ref(normalized.value)
  const waiting = computed(() => normalized.value.length >= 2 && !debouncedQuery.value)
  const resolving = ref(false)
  let generation = 0
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  function cancel() {
    generation++
    resolving.value = false
  }
  watch(
    searchQuery,
    (value) => {
      cancel()
      clearTimeout(debounceTimer)
      debouncedQuery.value = ''
      if (value.trim())
        debounceTimer = setTimeout(() => {
          debouncedQuery.value = normalized.value
        }, DEBOUNCE_MS)
    },
    { flush: 'sync' }
  )
  watch(
    () => router.currentRoute.value.fullPath,
    () => {
      cancel()
      close()
    }
  )
  onMounted(() => {
    void searchStore.ensureLoaded()
    void ensureUserResolverLoaded()
  })
  onScopeDispose(() => {
    cancel()
    clearTimeout(debounceTimer)
  })
  function onKeyUp(e: KeyboardEvent): void {
    if (!HOT_STOP_RE.test(e.key)) return
    if (searchStore.query.length === 0) return
    if (debounceTimer) {
      clearTimeout(debounceTimer)
      debounceTimer = undefined
    }
    debouncedQuery.value = normalized.value
  }

  /** Ссылка IPFS (или голый CID) открывается сразу, а не ищется. */
  function openIpfs(link: IpfsInput): void {
    searchStore.setQuery('')
    close()
    openLink(link)
  }

  /**
   * Вставили ссылку IPFS — открываем, не дожидаясь Enter. И раньше, чем поле
   * обрежет её до SEARCH_MAX_LENGTH: у приватной ссылки длинный ключ после `#`.
   */
  function onPaste(e: Event): void {
    const clipboard = (e as Event & { clipboardData?: Pick<DataTransfer, 'getData'> | null })
      .clipboardData
    const text = clipboard?.getData('text')?.trim() ?? ''
    const link = parseIpfsInput(text)
    if (!link && text.length > SEARCH_MAX_LENGTH && parseBastyonInput(text)) {
      e.preventDefault()
      void onEnter(text)
      return
    }
    if (!link) return
    e.preventDefault()
    openIpfs(link)
  }

  async function onEnter(value: string): Promise<void> {
    const request = ++generation
    const raw = value.trim()
    if (!raw) return

    const ipfs = parseIpfsInput(raw)
    if (ipfs) {
      openIpfs(ipfs)
      return
    }

    // Даже поврежденный приватный адрес нельзя отправлять в текстовый поиск.
    if (/#key=/i.test(raw)) return

    // Bastyon-URL — прямая навигация по таргету, как в оригинальном
    // `thislink()` (menu/index.js:827-836). Парсим до резолва ника:
    // строка вида `bastyon.com/@name` должна идти на профиль, не в поиск.
    const parsedUrl = parseBastyonInput(raw)
    if (parsedUrl) {
      close()
      searchStore.setQuery('')
      if (parsedUrl.kind === 'post') {
        void router.push(parsedUrl.path)
        return
      }
      if (parsedUrl.kind === 'profile') {
        router.push({ name: 'profile', params: { userName: parsedUrl.userName } })
        return
      }
      if (parsedUrl.kind === 'search') {
        searchStore.commit(parsedUrl.query)
        const query: Record<string, string> = { q: parsedUrl.query }
        if (parsedUrl.tagMode) query.type = 'posts'
        router.push({ path: '/search', query })
        return
      }
    }

    // Префикс @ — явный сигнал «это имя пользователя»: пытаемся резолвить
    // (локально, потом удалённо через searchusers) и навигировать прямо
    // на профиль, минуя поисковую выдачу.
    if (raw.startsWith('@')) {
      const name = raw.slice(1).trim()
      if (name) {
        resolving.value = true
        const local = resolveNameLocal(name)
        const address = local ?? (await resolveNameRemote(name))
        if (request !== generation) return
        resolving.value = false
        searchStore.setQuery('')
        close()
        if (address) {
          searchStore.commitUser(address, name)
          router.push({ name: 'profile', params: { userName: address } })
          return
        }
        // Не резолвился — fall back на обычный поиск без префикса.
        const fallback = searchStore.commit(name)
        if (fallback) router.push({ path: '/search', query: { q: fallback } })
        return
      }
    }

    const committed = searchStore.commit(raw)
    if (!committed) return
    close()
    router.push({ path: '/search', query: { q: committed } })
  }

  return { searchQuery, debouncedQuery, waiting, resolving, onKeyUp, onPaste, onEnter, cancel }
}
