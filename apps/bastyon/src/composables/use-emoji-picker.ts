import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { EMOJI_CATEGORIES, type EmojiCategoryId } from '@/helpers/common/emoji-list'
import { readRecentEmojis, rememberEmoji } from '@/helpers/common/recent-emojis'
type TabId = 'recent' | EmojiCategoryId

const ICONS: Record<TabId, string> = {
  recent: '🕘',
  smileys: '😀',
  people: '👋',
  animals: '🐻',
  food: '🍔',
  travel: '🚗',
  activities: '⚽',
  objects: '💡',
  symbols: '❤️',
  flags: '🏁',
}

export function useEmojiPicker(select: (value: string) => void) {
  /**
   * Недавние — как были при открытии: выбранное сразу не переставляет ряд под
   * курсором, его видно в следующий раз.
   */
  const noFlags = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)
  const recent = readRecentEmojis()

  const categories = EMOJI_CATEGORIES.filter((c) => !(noFlags && c.id === 'flags'))

  const tabs = computed<{ id: TabId; icon: string }[]>(() => [
    ...(recent.length ? [{ id: 'recent' as const, icon: ICONS.recent }] : []),
    ...categories.map((c) => ({ id: c.id, icon: ICONS[c.id] })),
  ])

  const active = ref<TabId>(recent.length ? 'recent' : 'smileys')

  const shown = computed<readonly string[]>(() =>
    active.value === 'recent'
      ? recent
      : (categories.find((c) => c.id === active.value)?.emojis ?? [])
  )

  const gridRef = useTemplateRef<HTMLElement | { $el?: HTMLElement }>('gridRef')

  function choose(id: TabId): void {
    active.value = id
    void nextTick(() => {
      const v = gridRef.value
      const el = v instanceof HTMLElement ? v : (v?.$el ?? null)
      if (el) el.scrollTop = 0
    })
  }

  function pick(emoji: string): void {
    rememberEmoji(emoji)
    select(emoji)
  }
  return { tabs, active, shown, choose, pick }
}
