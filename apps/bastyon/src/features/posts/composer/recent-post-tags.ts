import { RECENT_POST_TAGS_PREFIX } from '@/blockchain/constants/storage'
import { normalizeTag } from '../post-tags'

const MAX_RECENT_TAGS = 30

function historyKey(address: string, language: string) {
  return `${RECENT_POST_TAGS_PREFIX}${address}:${language}`
}

function uniqueTags(tags: unknown[]): string[] {
  const result = new Set<string>()
  for (const raw of tags) {
    if (typeof raw !== 'string') continue
    const tag = normalizeTag(raw)
    if (tag) result.add(tag)
    if (result.size === MAX_RECENT_TAGS) break
  }
  return [...result]
}

export function readRecentPostTags(address: string | null, language: string): string[] {
  if (!address) return []
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(historyKey(address, language)) ?? '[]')
    return Array.isArray(stored) ? uniqueTags(stored) : []
  } catch {
    return []
  }
}

export function rememberPostTags(address: string | null, language: string, tags: string[]) {
  if (!address || !tags.length) return
  try {
    const recent = uniqueTags([...tags, ...readRecentPostTags(address, language)])
    localStorage.setItem(historyKey(address, language), JSON.stringify(recent))
  } catch {
    // Если хранилище недоступно, пост всё равно успешно отправлен.
  }
}
