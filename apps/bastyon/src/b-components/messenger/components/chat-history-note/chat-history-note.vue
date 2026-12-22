<template>
  <SC_HistoryNote v-if="history?.error" class="error" role="status" data-testid="chat-history-note">
    <SC_HistoryLine>{{ errorText }}</SC_HistoryLine>
    <SC_HistoryDetails v-if="errorDetails">{{ errorDetails }}</SC_HistoryDetails>
    <SC_HistoryRetry type="button" @click="emit('retry')">
      {{ t('messenger.history.retry') }}
    </SC_HistoryRetry>
  </SC_HistoryNote>
  <SC_HistoryNote v-else-if="lines.length" role="note" data-testid="chat-history-note">
    <SC_HistoryLine v-for="line in lines" :key="line">{{ line }}</SC_HistoryLine>
  </SC_HistoryNote>
</template>

<script setup lang="ts">
import { SC_HistoryDetails, SC_HistoryLine, SC_HistoryNote, SC_HistoryRetry } from './styled'
import { useHistoryNote } from '@/features/messenger/room/use-history-note'
import type { ChatHistory } from '@/features/messenger/lib/chat-history'
const props = withDefaults(
  defineProps<{
    history: ChatHistory | null | undefined
    /** Сообщений в чате нет. */
    empty?: boolean
  }>(),
  { empty: false }
)

const emit = defineEmits<{ retry: [] }>()

const { t, lines, errorText, errorDetails } = useHistoryNote(props)
</script>
