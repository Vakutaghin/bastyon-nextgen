<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import type { Dialog } from '@/features/messenger/types'
import { useChatInvite } from '@/features/messenger/list/use-chat-invite'
import OrbitButton from '../controls/orbit-button.vue'
import AccountSummary from '../controls/account-summary.vue'
import { SC_Invite } from './rows.styled'

const props = defineProps<{ dialog?: Dialog; chatId: string; inviterId: string }>()
const { t } = useI18n()
const { title, invitedAt, state, declining, accept, decline } = useChatInvite(props)
</script>
<template>
  <SC_Invite data-testid="chat-invite">
    <AccountSummary
      v-if="dialog"
      :title="dialog.partner.name"
      :mark="dialog.partner.mark"
      :image="dialog.partner.avatar"
    />
    <h3>{{ title }} <TopicLink topic="chats#invites" /></h3>
    <small v-if="invitedAt">{{ invitedAt }}</small>
    <p v-if="state === 'gone' || state === 'failed'" role="alert">
      {{ t('messenger.invite.' + state) }}
    </p>
    <p v-else role="status">
      {{ t(state === 'accepting' ? 'messenger.invite.accepting' : 'messenger.invite.hint') }}
    </p>
    <div>
      <OrbitButton v-if="state === 'gone'" :busy="declining" @click="decline">{{
        t('messenger.invite.remove')
      }}</OrbitButton>
      <template v-else>
        <OrbitButton
          variant="soft"
          :busy="declining"
          :disabled="state === 'accepting'"
          data-testid="invite-decline"
          @click="decline"
          >{{ t('messenger.invite.decline') }}</OrbitButton
        >
        <OrbitButton
          :busy="state === 'accepting'"
          :disabled="declining"
          data-testid="invite-accept"
          @click="accept"
          >{{ t('messenger.invite.accept') }}</OrbitButton
        >
      </template>
    </div>
  </SC_Invite>
</template>
