<template>
  <SC_EmojiPickerContainer v-anchored="{ placement: 'topRight', offset: 8, alignOffset: 12 }">
    <EmojiPanel @select="handleSelect" />
  </SC_EmojiPickerContainer>
</template>

<script setup lang="ts">
// Окно эмодзи над полем чата; сами эмодзи по разделам — общая EmojiPanel.
import { vAnchored } from '@/components/ui-core/anchored'
import EmojiPanel from '@/components/emoji-panel/emoji-panel.vue'
import { SC_EmojiPickerContainer } from './styled'

const emit = defineEmits<{
  select: [emoji: string]
  close: []
}>()

function handleSelect(emoji: string): void {
  emit('select', emoji)
}
</script>
