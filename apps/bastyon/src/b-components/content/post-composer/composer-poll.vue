<template>
  <SC_Poll v-if="active">
    <!-- Опрос включает кнопка панели окна поста, убирает — крестик в его шапке. -->
    <SC_PollBody>
      <SC_PollHead>
        <PollIcon />
        <span>{{ t('postComposer.pollToggle') }}</span>
        <HelpLink topic="polls" />
        <SC_PollOptionRemove
          type="button"
          :aria-label="t('postComposer.pollRemove')"
          :title="t('postComposer.pollRemove')"
          :disabled="disabled"
          @click="emit('toggle', false)"
        >
          ×
        </SC_PollOptionRemove>
      </SC_PollHead>
      <SC_PollInput
        :value="title"
        :placeholder="t('postComposer.pollQuestion')"
        :aria-label="t('postComposer.pollQuestion')"
        :disabled="disabled"
        @input="emit('update:title', ($event.target as HTMLInputElement).value)"
      />

      <SC_PollOptionRow v-for="(opt, i) in options" :key="i">
        <SC_PollInput
          :value="opt"
          :placeholder="t('postComposer.pollOption', { n: i + 1 })"
          :aria-label="t('postComposer.pollOption', { n: i + 1 })"
          :disabled="disabled"
          @input="emit('updateOption', i, ($event.target as HTMLInputElement).value)"
        />
        <SC_PollOptionRemove
          v-if="options.length > 2"
          type="button"
          :aria-label="t('postComposer.pollRemoveOption')"
          :disabled="disabled"
          @click="emit('removeOption', i)"
        >
          ×
        </SC_PollOptionRemove>
      </SC_PollOptionRow>

      <SC_PollAddBtn
        type="button"
        :disabled="disabled || options.length >= MAX_POLL_OPTIONS"
        @click="emit('addOption')"
      >
        + {{ t('postComposer.pollAddOption') }}
      </SC_PollAddBtn>
    </SC_PollBody>
  </SC_Poll>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { PollIcon } from '@/components/icons'
import { MAX_POLL_OPTIONS } from '@/features/posts/composer-constants'
import {
  SC_Poll,
  SC_PollAddBtn,
  SC_PollBody,
  SC_PollHead,
  SC_PollInput,
  SC_PollOptionRemove,
  SC_PollOptionRow,
} from './composer-poll.styled'
import HelpLink from '@/b-components/help/help-link.vue'

defineProps<{
  active: boolean
  title: string
  options: string[]
  /** Идёт публикация поста: опрос уже в нём. */
  disabled?: boolean
}>()
const emit = defineEmits<{
  (e: 'toggle', active: boolean): void
  (e: 'update:title', value: string): void
  (e: 'updateOption', index: number, value: string): void
  (e: 'addOption'): void
  (e: 'removeOption', index: number): void
}>()

const { t } = useI18n()
</script>
