<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { useChatTransfer } from '@/features/messenger/room/use-chat-transfer'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Tools } from './tools.styled'
const props = defineProps<{ open: boolean; chatId: string; toAddress: string }>()
const emit = defineEmits<{ close: []; sent: [id: string] }>()
const { t } = useI18n()
const {
  amount,
  messageText,
  submitError,
  sending,
  setAmountInputRef,
  canSubmit,
  onAmountInput,
  undelivered,
  onCancel,
  onSubmit,
  onRetryMessage,
} = useChatTransfer(props, emit)
</script>
<template>
  <OrbitDialog
    :open="open"
    :persistent="sending"
    :title="t('messenger.sendPkoin')"
    @update:open="onCancel"
  >
    <template #context><TopicLink topic="pkoin-in-chat" /></template>
    <SC_Tools class="stack">
      <div>{{ t('messenger.recipient') }}</div>
      <strong>{{ toAddress }}</strong>
      <label
        >{{ t('messenger.amountPkoin')
        }}<input
          :ref="setAmountInputRef"
          :value="amount"
          inputmode="decimal"
          placeholder="0.00"
          :disabled="sending || !!undelivered"
          @input="onAmountInput"
      /></label>
      <label
        >{{ t('messenger.messageOptional')
        }}<textarea
          v-model="messageText"
          maxlength="200"
          rows="2"
          :disabled="sending || !!undelivered"
        />
      </label>
      <span v-if="submitError" role="alert">{{ submitError }}</span>
    </SC_Tools>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="onCancel">{{
        t('messenger.cancel')
      }}</OrbitButton>
      <OrbitButton v-if="undelivered" :busy="sending" @click="onRetryMessage">{{
        t('messenger.retryMessage')
      }}</OrbitButton>
      <OrbitButton v-else :busy="sending" :disabled="!canSubmit" @click="onSubmit">{{
        t('messenger.sendPkoin')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
