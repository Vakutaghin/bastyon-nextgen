<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Button from '@/components/button'
import Modal from '@/components/modal'
import { PhoneIcon, PhoneIncomingIcon, ClockCircleOutlined } from '@/components/icons'
import { SC_ToolButton } from '../chat-room/tools.styled'
import { useCallControl } from '@/features/messenger/calls/use-call-control'

const props = defineProps<{ roomId: string }>()
const { t } = useI18n()
const {
  calls,
  label,
  mode,
  mine,
  saving,
  busy,
  accessOpen,
  issue,
  showAccess,
  primary,
  permission,
} = useCallControl(props)
defineExpose({ showAccess })
</script>
<template>
  <template v-if="mode">
    <SC_ToolButton
      type="button"
      data-testid="chat-phone"
      :class="mode"
      :disabled="mode === 'dial' && busy"
      :aria-haspopup="mode === 'dial' ? undefined : 'dialog'"
      :title="
        calls.recording
          ? t(calls.dictating ? 'messenger.calls.dictating' : 'messenger.calls.recording')
          : t('messenger.calls.' + label)
      "
      :aria-label="t('messenger.calls.' + label)"
      @click="primary"
    >
      <PhoneIncomingIcon v-if="mode === 'allow'" />
      <PhoneIcon v-else />
      <ClockCircleOutlined v-if="mode === 'pending'" class="badge" />
    </SC_ToolButton>

    <Modal
      v-model:open="accessOpen"
      centered
      :width="400"
      :title="t('messenger.calls.access')"
      destroy-on-close
    >
      <p v-if="issue" role="alert">{{ t('messenger.calls.' + issue.message) }}</p>
      <div v-else>{{ t('messenger.calls.' + label + 'Hint') }}</div>
      <p v-if="calls.recording" role="status">
        {{ t(calls.dictating ? 'messenger.calls.dictating' : 'messenger.calls.recording') }}
      </p>
      <template #footer>
        <Button
          v-if="mode === 'checkBlocks'"
          type="primary"
          :disabled="calls.checkingBlocks"
          @click="calls.retryBlocks()"
        >
          {{ t('messenger.history.retry') }}
        </Button>
        <Button
          v-if="issue?.retry"
          type="primary"
          :disabled="busy"
          @click="permission(issue.retry.choice, issue.retry)"
        >
          {{ t('messenger.history.retry') }}
        </Button>
        <Button v-if="!issue && mode === 'allow'" :disabled="busy" @click="permission('decline')">
          {{ t('messenger.invite.decline') }}
        </Button>
        <Button
          v-if="!issue && (mode === 'allow' || mode === 'request')"
          type="primary"
          :disabled="busy"
          @click="permission(mode)"
        >
          {{ t('messenger.calls.' + label) }}
        </Button>
        <Button
          v-if="(mine || issue?.message === 'accessOn') && issue?.retry?.choice !== 'revoke'"
          danger
          :disabled="saving"
          @click="permission('revoke')"
        >
          {{ t('messenger.calls.revoke') }}
        </Button>
      </template>
    </Modal>
  </template>
</template>
