/**
 * Недавние эмодзи — на этом устройстве, общие для чатов, комментариев и
 * постов. Хранилище закрыто (приватное окно) — раздела просто нет.
 */

const STORAGE_KEY = 'bastyon_recent_emojis'
/** Два ряда по восемь — сколько помещается без прокрутки. */
export const RECENT_LIMIT = 24

export function readRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const list: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(list)) return []
    return list
      .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 16)
      .slice(0, RECENT_LIMIT)
  } catch {
    return []
  }
}

/** Выбранный — первым; повтор не дублируется. */
export function rememberEmoji(emoji: string): void {
  try {
    const next = [emoji, ...readRecentEmojis().filter((x) => x !== emoji)].slice(0, RECENT_LIMIT)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // нет места или хранилище закрыто — без «Недавних»
  }
}
