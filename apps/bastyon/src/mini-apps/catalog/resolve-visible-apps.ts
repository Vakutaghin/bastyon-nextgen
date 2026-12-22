import { barteron } from '@nextgen/barteron/identity'
import type { SearchHistoryEntry } from '@/stores/search-store-consts'
import { barteronIcon, occupiesBarteron, previewBarteron } from '../registry/barteron'
import type { RemoteAppEntry } from '../registry/remote-registry'
import { categoryById, type MiniAppCategoryId } from './categories'

export const barteronPin = {
  id: barteron.id,
  scope: barteron.scope,
  name: barteron.name,
  icon: barteronIcon,
} as const

export interface BuiltInCard extends RemoteAppEntry {
  readonly builtIn: true
}

export function marketplaceCard(
  query: string,
  category: MiniAppCategoryId | null,
  locale: string
): BuiltInCard | null {
  if (category && category !== 'marketplace') return null
  const tags = categoryById('marketplace').tags
  const terms = [
    barteron.name,
    ...barteron.previousNames,
    ...tags,
    ...Object.values(barteron.descriptions),
  ]
  if (!terms.some((term) => term.toLowerCase().includes(query.trim().toLowerCase()))) return null
  const lang = locale.slice(0, 2) as keyof typeof barteron.descriptions
  return {
    ...barteronPin,
    builtIn: true,
    tags,
    description: barteron.descriptions[lang] ?? barteron.descriptions.en,
  }
}

export function visibleRemote(entry: RemoteAppEntry) {
  return !previewBarteron || !occupiesBarteron(entry)
}

export function searchApps(
  entries: RemoteAppEntry[],
  query: string,
  locale: string,
  limit: number
) {
  if (!previewBarteron) return entries
  const local = marketplaceCard(query, null, locale)
  const remote = entries.filter(visibleRemote)
  return (local ? [local, ...remote] : remote).slice(0, limit)
}

// Project on read only. The stored ids, timestamps and permissions stay untouched.
export function visibleHistory(entries: SearchHistoryEntry[]) {
  if (!previewBarteron) return entries
  let shown = false
  const result: SearchHistoryEntry[] = []
  for (const entry of entries) {
    if (entry.kind !== 'app') {
      result.push(entry)
      continue
    }
    if (entry.value === barteron.id) {
      if (!shown) result.push({ ...entry, label: barteron.name, meta: { ...barteronPin } })
      shown = true
    } else if (
      !occupiesBarteron({
        ...entry.meta,
        id: entry.value,
        name: entry.meta?.name ?? entry.label,
      }) &&
      !occupiesBarteron({ id: entry.value, name: entry.label })
    )
      result.push(entry)
  }
  return result
}
