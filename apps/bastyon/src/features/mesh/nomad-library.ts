import { ref, watch } from 'vue'
import { RNS_CONFIG_PREFIX } from '@/blockchain/constants/storage'

export interface Visit {
  node: string
  path: string
  scroll?: number
}
export interface SitePreference {
  name: string
  trust: 'normal' | 'trusted' | 'ignored'
  identify: boolean
  auto: boolean
}
interface Library {
  recent: Visit[]
  bookmarks: Visit[]
  sites: Record<string, SitePreference>
  pages: { url: string; until: number; source: string }[]
}
export const urlOf = (v: Visit) => v.node + ':' + v.path
export const preference = (): SitePreference => ({
  name: '',
  trust: 'normal',
  identify: false,
  auto: false,
})
const empty = (): Library => ({ recent: [], bookmarks: [], pages: [], sites: {} })
const key = (owner: string) => RNS_CONFIG_PREFIX + 'NOMAD_' + owner
const entry = (v: Visit) => ({ node: v.node, path: v.path })
export function nomadLibrary(owner: () => string | null) {
  const library = ref<Library>(empty())
  const unsaved = ref(false)
  function prune() {
    const now = Date.now()
    let size = 0
    library.value.pages = library.value.pages
      .filter((p) => p.until > now && (size += p.source.length + p.url.length) <= 512 * 1024)
      .slice(0, 32)
  }
  watch(
    owner,
    (account) => {
      library.value = empty()
      unsaved.value = false
      if (account) {
        try {
          const raw = localStorage.getItem(key(account))
          if (raw) {
            const parsed = JSON.parse(raw)
            if (
              Array.isArray(parsed?.recent) &&
              Array.isArray(parsed.bookmarks) &&
              Array.isArray(parsed.pages) &&
              parsed.sites
            )
              library.value = parsed
          }
          prune()
        } catch {
          library.value = empty()
        }
      }
    },
    { immediate: true, flush: 'sync' }
  )
  function save() {
    const id = owner()
    if (!id) return
    try {
      prune()
      localStorage.setItem(key(id), JSON.stringify(library.value))
      unsaved.value = false
    } catch {
      unsaved.value = true
    }
  }
  function clear() {
    library.value.recent = []
    library.value.pages = []
    save()
  }
  function setSite(node: string, site: SitePreference) {
    if (!/^[a-f0-9]{32}$/.test(node)) return
    library.value.sites[node] = { ...site, identify: site.trust !== 'ignored' && site.identify }
    library.value.pages = library.value.pages.filter((p) => !p.url.startsWith(node + ':'))
    save()
  }
  function remember(v: Visit, source: string) {
    const lib = library.value
    const url = urlOf(v)
    lib.recent = [entry(v), ...lib.recent.filter((row) => urlOf(row) !== url)].slice(0, 80)
    lib.pages = lib.pages.filter((p) => p.url !== url)
    const ttl = Math.min(86400, Number(/^#!c=(\d+)\s*(?:\n|$)/.exec(source)?.[1] ?? 3600))
    if (
      ttl > 0 &&
      source.length <= 128 * 1024 &&
      !lib.sites[v.node]?.identify &&
      !source.includes('`<')
    ) {
      lib.pages.unshift({ url, source, until: Date.now() + ttl * 1000 })
    }
    save()
  }
  function cached(v: Visit) {
    prune()
    return library.value.pages.find((p) => p.url === urlOf(v))?.source
  }
  function bookmark(v: Visit) {
    const items = library.value.bookmarks
    const index = items.findIndex((row) => urlOf(row) === urlOf(v))
    if (index < 0) library.value.bookmarks = [entry(v), ...items].slice(0, 100)
    else items.splice(index, 1)
    save()
  }
  return { library, unsaved, save, clear, setSite, remember, cached, bookmark }
}
