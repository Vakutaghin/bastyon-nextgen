<template>
  <!-- Найденное сообщение: чат и когда, ниже — кто написал и слова в контексте. -->
  <SC_PersonRow type="button" data-testid="chat-search-message">
    <GroupAvatar
      v-if="dialog.group"
      :src="dialog.partner.avatar"
      :name="dialog.partner.name"
      :member-ids="dialog.group.previewIds"
      :size="40"
    />
    <Avatar
      v-else
      :src="dialog.partner.avatar"
      :alt="dialog.partner.name || dialog.partner.id"
      :fallback-text="dialog.partner.name || dialog.partner.id"
      :size="40"
      :verified="dialog.partner.verified"
      :mark="dialog.partner.mark"
      shape="circle"
    />
    <SC_HitInfo>
      <SC_HitHead>
        <SC_PersonName>{{ dialog.partner.name }}</SC_PersonName>
        <SC_HitTime>{{ when }}</SC_HitTime>
      </SC_HitHead>
      <SC_HitText>
        <SC_HitSender v-if="sender">{{ sender }}</SC_HitSender>
        <span v-if="mediaMark" aria-hidden="true">{{ mediaMark }} </span>
        <template v-for="(part, i) in parts" :key="i">
          <mark v-if="part.mark">{{ part.text }}</mark>
          <span v-else>{{ part.text }}</span>
        </template>
      </SC_HitText>
    </SC_HitInfo>
  </SC_PersonRow>
</template>

<script setup lang="ts">
import { useMessageHit } from '@/features/messenger/list/use-message-hit'

import Avatar from '@/components/avatar/avatar.vue'

import type { Dialog, Message } from '@/features/messenger/types'

import GroupAvatar from '../group-avatar/group-avatar.vue'
import {
  SC_HitHead,
  SC_HitInfo,
  SC_HitSender,
  SC_HitText,
  SC_HitTime,
  SC_PersonName,
  SC_PersonRow,
} from './styled'

const props = defineProps<{ dialog: Dialog; message: Message; tokens: readonly string[] }>()

const { when, sender, mediaMark, parts } = useMessageHit(props)
</script>
