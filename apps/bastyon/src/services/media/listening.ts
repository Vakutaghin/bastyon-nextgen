import { AUDIO_BOOKMARKS_PREFIX } from '@/blockchain/constants/storage'
import { formatDuration } from './media-post'

export const clock = (seconds: number) => formatDuration(seconds) || '0:00'

/** Время от начала записи, а не время суток. */
export function parseListeningTime(raw: string, duration: number): number | null {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(raw.trim())
  if (!match || Number(match[3]) >= 60 || (match[1] && Number(match[2]) >= 60)) return null
  const value = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3])
  return Number.isSafeInteger(value) && (!duration || value < duration) ? value : null
}

export interface Bookmark {
  time: number
  name: string
}
function key(owner: string | null, id: string) {
  return AUDIO_BOOKMARKS_PREFIX + (owner || 'guest') + ':' + id
}

export function bookmarks(owner: string | null, id: string): Bookmark[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(key(owner, id)) || '[]')
    return Array.isArray(items)
      ? items.filter(
          (item) =>
            item &&
            Number.isSafeInteger(item.time) &&
            item.time >= 0 &&
            typeof item.name === 'string'
        )
      : []
  } catch {
    return []
  }
}

/** Одна закладка на секунду. Повторное сохранение меняет подпись. */
export function editBookmark(
  owner: string | null,
  id: string,
  time: number,
  name: string | null
): boolean {
  if (!id || !Number.isSafeInteger(time) || time < 0) return false
  const list = bookmarks(owner, id).filter((item) => item.time !== time)
  if (name !== null) list.push({ time, name: name.trim().slice(0, 120) })
  try {
    if (list.length)
      localStorage.setItem(key(owner, id), JSON.stringify(list.sort((a, b) => a.time - b.time)))
    else localStorage.removeItem(key(owner, id))
    return true
  } catch {
    return false
  }
}
