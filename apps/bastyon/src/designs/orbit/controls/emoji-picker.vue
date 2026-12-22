<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useEmojiPicker } from '@/composables/use-emoji-picker'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Emoji } from './styled'
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ select: [value: string] }>()
const { t } = useI18n()
const { tabs, active, shown, choose, pick } = useEmojiPicker((value) => emit('select', value))
</script>
<template>
  <OrbitDialog v-model:open="open" :title="t('comments.emoji')">
    <SC_Emoji>
      <div role="group" :aria-label="t('emoji.categories')">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          :aria-label="t('emoji.' + tab.id)"
          :aria-pressed="tab.id === active"
          @click="choose(tab.id)"
        >
          {{ tab.icon }}
        </button>
      </div>
      <strong>{{ t('emoji.' + active) }}</strong>
      <div ref="gridRef" data-testid="emoji-grid">
        <button v-for="symbol in shown" :key="symbol" type="button" @click="pick(symbol)">
          {{ symbol }}
        </button>
      </div>
    </SC_Emoji>
  </OrbitDialog>
</template>
