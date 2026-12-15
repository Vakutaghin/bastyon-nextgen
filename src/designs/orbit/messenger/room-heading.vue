<script setup lang="ts">
import { computed, ref, defineAsyncComponent, watchPostEffect, watch } from 'vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import { useI18n } from 'vue-i18n'
import OrbitButton from '../controls/orbit-button.vue'
import { Users, Search, Ellipsis, PhoneIncoming, Phone, Clock3 } from '@lucide/vue'
import { useMessengerStore } from '@/features/messenger/store'
import AccountSummary from '../controls/account-summary.vue'
import { isMeshDialogId } from '@/mesh/ids'
import { useCallControl } from '@/features/messenger/calls/use-call-control'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import CallHistory from './call-history.vue'
import ChatBlock from './chat-block.vue'
defineEmits<{ search: [] }>()
const store = useMessengerStore()
const { t } = useI18n()
const dialog = computed(() => store.activeDialog)
const target = computed(() =>
  store.inviteViewActive && store.lastTargetAddress
    ? store.userProfiles[store.lastTargetAddress]
    : null
)
const ChatExport = defineAsyncComponent(() => import('./chat-export.vue'))
const exporting = ref('')
const direct = computed(() => {
  const id = store.activeChatId
  return id && !dialog.value?.group && !isMeshDialogId(id) ? id : ''
})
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
} = useCallControl({
  get roomId() {
    return direct.value
  },
})
const historyOpen = ref(false)
const block = ref(false)
const count = computed(() => (direct.value ? calls.history(direct.value).length : 0))
watch(direct, () => {
  historyOpen.value = false
  block.value = false
})
watchPostEffect(() => {
  const shortcut = calls.shortcut
  if (!direct.value || shortcut?.room !== direct.value) return
  calls.shortcut = undefined
  if (shortcut.target === calls.rowAction(direct.value)) action(shortcut.target)
})
const menu = computed(() => [
  ...(dialog.value?.group ? [{ id: 'group', label: t('messenger.group.info') }] : []),
  ...(count.value
    ? [{ id: 'history', label: t('messenger.calls.history') + ' (' + count.value + ')' }]
    : []),
  ...(direct.value && mode.value ? [{ id: 'access', label: t('messenger.calls.access') }] : []),
  { id: 'export', label: t('messenger.export.room') },
  ...(direct.value ? [{ id: 'block', label: t('messenger.blockSettings') }] : []),
])
function action(key: string) {
  if (!store.activeChatId) return
  if (key === 'access') showAccess()
  if (key === 'history') historyOpen.value = true
  if (key === 'block') block.value = true
  if (key === 'group') store.openGroupInfo(store.activeChatId)
  if (key === 'export') exporting.value = store.activeChatId
}
</script>
<template>
  <AccountSummary
    :title="dialog?.partner.name || target?.name || store.lastTargetAddress || t('messenger.chat')"
    :mark="dialog?.partner.mark"
    :image="dialog?.partner.avatar"
    :detail="
      dialog?.group
        ? dialog.group.unencrypted
          ? t('messenger.group.unencrypted')
          : t('messenger.group.members', { n: dialog.group.memberCount }, dialog.group.memberCount)
        : undefined
    "
  >
    <template v-if="dialog?.group" #icon><Users :size="19" /></template>
  </AccountSummary>
  <OrbitButton
    v-if="direct && mode && !calls.call"
    data-testid="chat-phone"
    :variant="mode === 'allow' ? 'primary' : 'soft'"
    :disabled="mode === 'dial' && busy"
    :aria-haspopup="mode === 'dial' ? undefined : 'dialog'"
    :title="
      calls.recording
        ? t(calls.dictating ? 'messenger.calls.dictating' : 'messenger.calls.recording')
        : t('messenger.calls.' + label)
    "
    :icon-label="t('messenger.calls.' + label)"
    @click="primary"
  >
    <PhoneIncoming v-if="mode === 'allow'" :size="19" /><Clock3
      v-else-if="mode === 'pending'"
      :size="19"
    /><Phone v-else :size="19" />
  </OrbitButton>
  <OrbitButton
    v-if="store.activeChatId"
    data-testid="room-search-toggle"
    variant="ghost"
    :icon-label="t('messenger.searchPlaceholder')"
    @click="$emit('search')"
    ><Search :size="19"
  /></OrbitButton>
  <OrbitMenu
    v-if="store.activeChatId"
    compact
    :label="t('a11y.chatActions')"
    :items="menu"
    @select="action"
    ><Ellipsis :size="19"
  /></OrbitMenu>
  <OrbitDialog
    v-model:open="accessOpen"
    v-if="direct && mode && accessOpen"
    :title="t('messenger.calls.access')"
    :persistent="saving"
  >
    <p v-if="issue" role="alert">{{ t('messenger.calls.' + issue.message) }}</p>
    <div v-else>{{ t('messenger.calls.' + label + 'Hint') }}</div>
    <p v-if="calls.recording" role="status">
      {{ t(calls.dictating ? 'messenger.calls.dictating' : 'messenger.calls.recording') }}
    </p>
    <template #actions>
      <OrbitButton
        v-if="mode === 'checkBlocks'"
        variant="primary"
        :disabled="calls.checkingBlocks"
        @click="calls.retryBlocks()"
      >
        {{ t('messenger.history.retry') }}
      </OrbitButton>
      <OrbitButton
        v-if="issue?.retry"
        variant="primary"
        :disabled="busy"
        @click="permission(issue.retry.choice, issue.retry)"
      >
        {{ t('messenger.history.retry') }}
      </OrbitButton>
      <OrbitButton
        v-if="!issue && mode === 'allow'"
        variant="soft"
        :disabled="busy"
        @click="permission('decline')"
      >
        {{ t('messenger.invite.decline') }}
      </OrbitButton>
      <OrbitButton
        v-if="!issue && (mode === 'allow' || mode === 'request')"
        variant="primary"
        :disabled="busy"
        @click="permission(mode)"
      >
        {{ t('messenger.calls.' + label) }}
      </OrbitButton>
      <OrbitButton
        v-if="(mine || issue?.message === 'accessOn') && issue?.retry?.choice !== 'revoke'"
        variant="danger"
        :disabled="saving"
        @click="permission('revoke')"
      >
        {{ t('messenger.calls.revoke') }}
      </OrbitButton>
    </template>
  </OrbitDialog>
  <CallHistory
    v-if="direct && historyOpen"
    :key="direct"
    :room-id="direct"
    @close="historyOpen = false"
  />
  <ChatBlock v-if="direct && block" :key="direct" :room-id="direct" @close="block = false" />
  <ChatExport v-if="exporting" :key="exporting" :room-id="exporting" @close="exporting = ''" />
</template>
