<script setup lang="ts">
import { useHiddenChats } from '@/features/messenger/room/use-hidden-chats'
import AccountSummary from '../controls/account-summary.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Settings } from './settings.styled'
defineEmits<{ rules: []; select: [id: string] }>()
const { screen, t, rows } = useHiddenChats()
</script>
<template>
  <OrbitDialog v-model:open="screen.manageOpen" :title="t('messenger.screen.manageTitle')">
    <SC_Settings>
      <p>{{ t('messenger.screen.manageLead') }}</p>
      <p v-if="!rows.length" data-testid="screen-manage-empty">
        {{ t('messenger.screen.noneHidden') }}
      </p>
      <div
        v-for="{ dialog, reason } in rows"
        :key="dialog.id"
        class="row"
        data-testid="screen-manage-row"
      >
        <button
          class="person"
          type="button"
          data-testid="screen-manage-open"
          :aria-label="t('messenger.screen.open') + ' ' + dialog.partner.name"
          @click="$emit('select', dialog.id)"
        >
          <AccountSummary
            :title="dialog.partner.name || dialog.partner.id"
            :image="dialog.partner.avatar"
            :detail="reason"
          >
            <template v-if="dialog.unreadCount" #badge>{{
              dialog.unreadCount > 99 ? '99+' : dialog.unreadCount
            }}</template>
          </AccountSummary>
        </button>
        <OrbitButton
          variant="soft"
          :aria-label="t('messenger.screen.unhideOf', { name: dialog.partner.name })"
          data-testid="screen-manage-unhide"
          @click="screen.unhideChat(dialog)"
          >{{ t('messenger.screen.unhideShort') }}</OrbitButton
        >
      </div>
    </SC_Settings>
    <template #actions
      ><OrbitButton variant="soft" data-testid="screen-manage-rules" @click="$emit('rules')">{{
        t('messenger.screen.rules')
      }}</OrbitButton></template
    >
  </OrbitDialog>
</template>
