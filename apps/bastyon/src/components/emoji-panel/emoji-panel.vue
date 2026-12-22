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
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEmojiPicker } from '@/composables/use-emoji-picker'
import {
  SC_EmojiCell,
  SC_EmojiGrid,
  SC_EmojiPanel,
  SC_EmojiSectionTitle,
  SC_EmojiTab,
  SC_EmojiTabs,
} from './styled'

const emit = defineEmits<{ select: [emoji: string] }>()

const { t } = useI18n()
const uid = useId()

const { tabs, active, shown, choose, pick } = useEmojiPicker((value) => emit('select', value))
</script>
