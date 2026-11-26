<template>
  <SC_EmojiPanel class="emoji-panel">
    <SC_EmojiTabs role="tablist" :aria-label="t('emoji.categories')">
      <SC_EmojiTab
        v-for="tab in tabs"
        :id="`${uid}-tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        :data-category="tab.id"
        :aria-selected="tab.id === active"
        :aria-controls="`${uid}-grid`"
        :title="t(`emoji.${tab.id}`)"
        :aria-label="t(`emoji.${tab.id}`)"
        @click.stop.prevent="choose(tab.id)"
      >
        {{ tab.icon }}
      </SC_EmojiTab>
    </SC_EmojiTabs>
    <SC_EmojiSectionTitle aria-hidden="true">{{ t(`emoji.${active}`) }}</SC_EmojiSectionTitle>
    <SC_EmojiGrid
      :id="`${uid}-grid`"
      ref="gridRef"
      role="tabpanel"
      data-testid="emoji-grid"
      :aria-labelledby="`${uid}-tab-${active}`"
    >
      <SC_EmojiCell
        v-for="emoji in shown"
        :key="emoji"
        type="button"
        @click.stop.prevent="pick(emoji)"
      >
        {{ emoji }}
      </SC_EmojiCell>
    </SC_EmojiGrid>
  </SC_EmojiPanel>
</template>

<script setup lang="ts">
/**
 * Выбор эмодзи по разделам — общий для чата, комментариев и редактора поста.
 * Сверху — разделы (недавние первыми, если есть), под ними — эмодзи раздела.
 * Рисуется один раздел: их почти две тысячи, все сразу — лишняя тяжесть для
 * телефона. На Windows флагов нет: её шрифт рисует вместо них две буквы.
 */
import { computed, nextTick, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { EMOJI_CATEGORIES, type EmojiCategoryId } from '@/helpers/common/emoji-list'
import { readRecentEmojis, rememberEmoji } from './recent-emojis'
import {
  SC_EmojiCell,
  SC_EmojiGrid,
  SC_EmojiPanel,
  SC_EmojiSectionTitle,
  SC_EmojiTab,
  SC_EmojiTabs,
} from './styled'

type TabId = 'recent' | EmojiCategoryId

const emit = defineEmits<{ select: [emoji: string] }>()

const { t } = useI18n()
const uid = useId()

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

const noFlags = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)

/**
 * Недавние — как были при открытии: выбранное сразу не переставляет ряд под
 * курсором, его видно в следующий раз.
 */
const recent = readRecentEmojis()

const categories = EMOJI_CATEGORIES.filter((c) => !(noFlags && c.id === 'flags'))

const tabs = computed<{ id: TabId; icon: string }[]>(() => [
  ...(recent.length ? [{ id: 'recent' as const, icon: ICONS.recent }] : []),
  ...categories.map((c) => ({ id: c.id, icon: ICONS[c.id] })),
])

const active = ref<TabId>(recent.length ? 'recent' : 'smileys')

const shown = computed<readonly string[]>(() =>
  active.value === 'recent' ? recent : (categories.find((c) => c.id === active.value)?.emojis ?? [])
)

const gridRef = ref<HTMLElement | { $el?: HTMLElement } | null>(null)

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
  emit('select', emoji)
}
</script>
