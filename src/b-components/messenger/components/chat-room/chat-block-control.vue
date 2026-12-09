<template>
  <SC_BlockBtn type="button" :class="{ blocked }" :title="label" :aria-label="label" @click="show">
    <StopOutlined />
  </SC_BlockBtn>
  <Modal
    :open="open"
    centered
    :title="t('messenger.blockSettings')"
    :ok-text="undo ? t('messenger.unblockUser') : t('messenger.blockUser')"
    :ok-type="undo ? 'primary' : 'danger'"
    :cancel-text="t('messenger.cancel')"
    :confirm-loading="saving"
    :ok-button-props="{ disabled: pending || !target }"
    :cancel-button-props="{ disabled: saving }"
    :closable="!saving"
    :keyboard="!saving"
    :mask-closable="!saving"
    @ok="apply"
    @cancel="open = false"
  >
    <SC_BlockOptions>
      <RadioGroup
        v-model:value="scope"
        :disabled="saving"
        :aria-label="t('messenger.blockSettings')"
      >
        <Radio value="chat" :disabled="accountBlocked">{{ t('messenger.blockChatsOnly') }}</Radio>
        <Radio v-if="address" value="account">{{ t('messenger.blockChatsAndAccount') }}</Radio>
      </RadioGroup>
      <p v-if="scope === 'account'">
        {{ undo ? t('commentsMsg.unblockConfirmContent') : t('messenger.publicBlockHint') }}
      </p>
      <Checkbox v-if="!undo" v-model:checked="remove" :disabled="saving">
        {{ t('messenger.removeOwnDialog') }}
      </Checkbox>
    </SC_BlockOptions>
  </Modal>
</template>

<script setup lang="ts">
import { toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import Checkbox from '@/components/checkbox'
import Radio, { RadioGroup } from '@/components/radio'
import { StopOutlined } from '@/components/icons'
import { useChatBlockDialog } from './use-chat-block-dialog'
import { SC_BlockBtn, SC_BlockOptions } from './styled'

const props = defineProps<{ roomId: string; removeDialog: (roomId: string) => void }>()
const { t } = useI18n()
const {
  target,
  open,
  saving,
  remove,
  scope,
  address,
  accountBlocked,
  blocked,
  label,
  undo,
  pending,
  show,
  apply,
} = useChatBlockDialog(toRef(props, 'roomId'), props.removeDialog)
</script>
