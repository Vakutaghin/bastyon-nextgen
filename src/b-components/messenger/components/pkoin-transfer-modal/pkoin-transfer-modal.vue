<template>
  <Teleport to="body">
    <SC_Backdrop v-if="open" @click.self="onCancel">
      <SC_Modal>
        <SC_Header>
          <span aria-hidden="true">💎</span>
          <span>{{ t('messenger.sendPkoin') }}</span>
          <HelpLink topic="pkoin-in-chat" />
        </SC_Header>

        <SC_Body>
          <SC_Field>
            <SC_Label>{{ t('messenger.recipient') }}</SC_Label>
            <SC_Recipient>{{ toAddress }}</SC_Recipient>
          </SC_Field>

          <SC_Field>
            <SC_Label for="pkoin-amount-input">{{ t('messenger.amountPkoin') }}</SC_Label>
            <SC_Input
              id="pkoin-amount-input"
              :ref="setAmountInputRef"
              :value="amount"
              type="text"
              inputmode="decimal"
              placeholder="0.00"
              :disabled="sending"
              @input="onAmountInput"
            />
            <SC_Error v-if="amountError">{{ amountError }}</SC_Error>
          </SC_Field>

          <SC_Field>
            <SC_Label for="pkoin-msg-input">{{ t('messenger.messageOptional') }}</SC_Label>
            <SC_Textarea
              id="pkoin-msg-input"
              v-model="messageText"
              :placeholder="t('messenger.pkoinMessagePlaceholder')"
              rows="2"
              maxlength="200"
              :disabled="sending"
            />
          </SC_Field>

          <SC_Error v-if="submitError">{{ submitError }}</SC_Error>
        </SC_Body>

        <SC_Footer>
          <SC_Button type="button" :disabled="sending" @click="onCancel">{{
            t('messenger.cancel')
          }}</SC_Button>
          <!-- Перевод уже в сети, не доставлено только сообщение: повторяем
               сообщение, а не транзакцию (V2). -->
          <SC_Button
            v-if="undelivered"
            type="button"
            :primary="true"
            :disabled="sending"
            @click="onRetryMessage"
          >
            {{ sending ? t('messenger.sending') : t('messenger.retryMessage') }}
          </SC_Button>
          <SC_Button
            v-else
            type="button"
            :primary="true"
            :disabled="!canSubmit || sending"
            @click="onSubmit"
          >
            {{ sending ? t('messenger.sending') : t('messenger.send') }}
          </SC_Button>
        </SC_Footer>
      </SC_Modal>
    </SC_Backdrop>
  </Teleport>
</template>

<script setup lang="ts">
import { useChatTransfer } from '@/features/messenger/room/use-chat-transfer'
import { useI18n } from 'vue-i18n'
import {
  SC_Backdrop,
  SC_Modal,
  SC_Header,
  SC_Body,
  SC_Field,
  SC_Label,
  SC_Input,
  SC_Textarea,
  SC_Recipient,
  SC_Error,
  SC_Footer,
  SC_Button,
} from './styled'
import HelpLink from '@/b-components/help/help-link.vue'

const props = defineProps<{
  open: boolean
  chatId: string
  toAddress: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'sent', txid: string): void
}>()

const { t } = useI18n()
const {
  amount,
  messageText,
  amountError,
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
