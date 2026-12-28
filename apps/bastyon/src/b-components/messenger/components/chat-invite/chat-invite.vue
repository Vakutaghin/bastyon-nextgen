<template>
  <SC_InviteWrap data-testid="chat-invite">
    <SC_InviteCard>
      <GroupAvatar
        v-if="dialog?.group"
        :src="dialog.partner.avatar"
        :name="dialog.partner.name"
        :member-ids="dialog.group.previewIds"
        :size="64"
      />
      <Avatar
        v-else
        :src="dialog?.partner.avatar"
        :alt="inviterName"
        :fallback-text="inviterName"
        :size="64"
        :verified="dialog?.partner.verified"
        :mark="dialog?.partner.mark"
        shape="circle"
      />

      <SC_InviteTitle>{{ title }}</SC_InviteTitle>
      <SC_InviteText v-if="invitedAt">{{ invitedAt }}</SC_InviteText>

      <SC_InviteText v-if="state === 'gone'" class="error" role="alert">
        {{ t('messenger.invite.gone') }}
      </SC_InviteText>
      <SC_InviteText v-else-if="state === 'failed'" class="error" role="alert">
        {{ t('messenger.invite.failed') }}
      </SC_InviteText>
      <SC_InviteText v-else-if="state === 'accepting'" role="status">
        {{ t('messenger.invite.accepting') }}
      </SC_InviteText>
      <SC_InviteText v-else
        >{{ t('messenger.invite.hint') }} <HelpLink topic="chats#invites"
      /></SC_InviteText>

      <SC_InviteActions>
        <Button v-if="state === 'gone'" :loading="declining" type="primary" @click="decline">
          {{ t('messenger.invite.remove') }}
        </Button>
        <template v-else>
          <Button
            :loading="declining"
            :disabled="state === 'accepting'"
            data-testid="invite-decline"
            @click="decline"
          >
            {{ t('messenger.invite.decline') }}
          </Button>
          <Button
            type="primary"
            :disabled="declining"
            :loading="state === 'accepting'"
            data-testid="invite-accept"
            @click="accept"
          >
            {{ t('messenger.invite.accept') }}
          </Button>
        </template>
      </SC_InviteActions>
    </SC_InviteCard>
  </SC_InviteWrap>
</template>

<script setup lang="ts">
import { useChatInvite } from '@/features/messenger/list/use-chat-invite'

import { useI18n } from 'vue-i18n'

import Avatar from '@/components/avatar/avatar.vue'
import Button from '@/components/button'

import GroupAvatar from '../group-avatar/group-avatar.vue'

import type { Dialog } from '@/features/messenger/types'
import {
  SC_InviteActions,
  SC_InviteCard,
  SC_InviteText,
  SC_InviteTitle,
  SC_InviteWrap,
} from './styled'
import HelpLink from '@/b-components/help/help-link.vue'

/**
 * Приглашение в чат или группу: принять или отклонить, как в прежнем
 * клиенте. Раньше чат вступал сам при открытии, а окна не было вовсе.
 */
const props = defineProps<{
  chatId: string
  /** Чат из списка; без него (открыли раньше, чем пришёл список) — только кто пригласил. */
  dialog: Dialog | null
  /** Matrix-id пригласившего. */
  inviterId: string
}>()

const { t } = useI18n()
const { state, declining, invitedAt, inviterName, title, accept, decline } = useChatInvite(props)
</script>
