<template>
  <SC_EmojiGridPanel>
    <EmojiPanel @select="emit('select', $event)" />
  </SC_EmojiGridPanel>
</template>

<script setup lang="ts">
// Пикер эмодзи в Popover: форма комментария и редактор поста. Эмодзи по
// разделам — общая EmojiPanel (та же, что в мессенджере).
import EmojiPanel from '@/components/emoji-panel/emoji-panel.vue'
import { SC_EmojiGridPanel } from './styled'

const emit = defineEmits<{
  select: [emoji: string]
}>()
</script>
