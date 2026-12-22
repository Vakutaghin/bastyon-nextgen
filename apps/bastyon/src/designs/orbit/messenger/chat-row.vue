<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { appToast } from '@/services/toast/app-toast'
import { useI18n } from 'vue-i18n'
import {
  AtSign,
  BellOff,
  Ellipsis,
  EyeOff,
  PhoneIncoming,
  PhoneMissed,
  Pin,
  RadioTower,
  Users,
} from '@lucide/vue'
import type { Dialog } from '@/features/messenger/types'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'
import { useChatRow } from '@/features/messenger/list/use-chat-row'
import { useMessengerStore } from '@/features/messenger/store'
import AccountSummary from '../controls/account-summary.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import OrbitButton from '../controls/orbit-button.vue'
import ChatBlock from './chat-block.vue'
import { SC_Row } from './rows.styled'

const props = defineProps<{ dialog: Dialog; selected?: boolean }>()
const emit = defineEmits<{ select: [] }>()
const { t } = useI18n()
const store = useMessengerStore()
const {
  networkTitle,
  isGroup,
  callAction,
  groupTitle,
  canMute,
  archive,
  canArchive,
  archived,
  archiveConfirm,
  screenReasonOf,
  canScreen,
  screenedTitle,
  onToggleScreen,
  lastMessage,
  senderPrefix,
  lastMessagePreview,
  invitePreview,
  formatTime,
  isMine,
  lastMark,
  lastFailed,
  canPin,
  pinned,
  onTogglePinned,
  toggleMuted,
  onlyMentions,
  canSetMentions,
  mentionsLabel,
  toggleMentions,
  prepareMentionJump,
} = useChatRow(props)
const calls = useAudioCallStore()
function openMention() {
  prepareMentionJump()
  emit('select')
}
function shortcut() {
  if (!callAction.value) return
  calls.shortcut = { room: props.dialog.id, target: callAction.value }
  emit('select')
}
const block = ref(false)
type Confirmation = Omit<ReturnType<typeof archiveConfirm>, 'onOk'> & {
  onOk: () => void | Promise<void>
}
const confirm = shallowRef<Confirmation>()
const menu = computed(() => {
  const d = props.dialog
  const items = []
  if (isGroup.value && !d.invite) items.push({ id: 'group', label: t('messenger.group.info') })
  if (canPin.value)
    items.push({ id: 'pin', label: t(pinned.value ? 'messenger.unpinChat' : 'messenger.pinChat') })
  if (canMute.value)
    items.push({ id: 'mute', label: t(d.muted ? 'messenger.notifyOn' : 'messenger.notifyOff') })
  if (canSetMentions.value) items.push({ id: 'mentions', label: mentionsLabel.value })
  if (canScreen.value)
    items.push({
      id: 'screen',
      label: t(screenReasonOf.value ? 'messenger.screen.unhide' : 'messenger.screen.hide'),
    })
  if (canArchive.value)
    items.push({
      id: 'archive',
      label: t(archived.value ? 'messenger.archive.menuStop' : 'messenger.archive.menuStart'),
    })
  if (!isGroup.value && canMute.value)
    items.push({ id: 'block', label: t('messenger.blockSettings') })
  items.push({
    id: 'remove',
    label: t(
      d.invite
        ? 'messenger.invite.decline'
        : d.group
          ? 'messenger.group.leave'
          : 'chat.deleteDialog'
    ),
  })
  return items
})
function action(key: string) {
  if (key === 'group') store.openGroupInfo(props.dialog.id)
  if (key === 'pin') onTogglePinned()
  if (key === 'mute') toggleMuted()
  if (key === 'mentions') toggleMentions()
  if (key === 'screen') onToggleScreen()
  if (key === 'block') block.value = true
  if (key === 'archive') confirm.value = archiveConfirm()
  if (key === 'remove') {
    const d = props.dialog
    if (d.invite) return emit('select')
    confirm.value = {
      title: t(d.group ? 'messenger.group.leaveConfirmTitle' : 'chat.deleteDialogConfirmTitle'),
      content:
        t(d.group ? 'messenger.group.leaveConfirmText' : 'chat.deleteDialogConfirmText', {
          name: d.partner.name,
        }) + (archive.hasCopy(d.id) ? ' ' + t('messenger.archive.deleteWithChat') : ''),
      okText: t(d.group ? 'messenger.group.leave' : 'chat.delete'),
      cancelText: t('chat.cancel'),
      onOk: () => store.deleteDialog(d.id),
    }
  }
}
async function apply() {
  const request = confirm.value
  confirm.value = undefined
  try {
    await request?.onOk()
  } catch {
    appToast.error({ message: t('subscriptions.errFailed') })
  }
}
</script>
<template>
  <SC_Row
    :data-selected="selected"
    :data-unread="!!dialog.unreadCount || dialog.hasUnread"
    data-testid="chat-row"
    :data-group="isGroup || undefined"
  >
    <button
      type="button"
      class="main"
      :aria-current="selected || undefined"
      @click="emit('select')"
    >
      <AccountSummary
        :title="dialog.partner.name || dialog.partner.id"
        :image="dialog.partner.avatar"
        :mark="dialog.partner.mark || (dialog.partner.verified ? 'verified' : null)"
      >
        <template v-if="isGroup" #icon><Users :size="21" /></template>
        <template #badge>
          <Users v-if="isGroup" :size="15" :title="groupTitle" :aria-label="groupTitle" />
          <RadioTower v-if="networkTitle" :size="15" :aria-label="networkTitle" />
          <Pin v-if="pinned" :size="14" :aria-label="t('messenger.pinnedMark')" />
          <BellOff v-if="dialog.muted" :size="14" :aria-label="t('messenger.notifyMuted')" />
          <AtSign v-if="onlyMentions" :size="14" :aria-label="t('messenger.notifyMentions')" />
          <EyeOff v-if="screenedTitle" :size="14" :aria-label="screenedTitle" />
          <time>{{
            formatTime(lastMessage?.timestamp ?? (dialog.invite ? dialog.createdAt : undefined))
          }}</time>
        </template>
        <template #detail>
          <small v-if="callAction" class="call">
            {{
              t(
                callAction === 'access' ? 'messenger.calls.accessRequest' : 'messenger.calls.missed'
              )
            }}
          </small>
          <small v-if="lastMessage">
            <span
              v-if="lastMark"
              :title="lastMark.title"
              :aria-label="lastMark.title"
              :class="{ done: lastMark.done }"
              >{{ lastMark.mark }}
            </span>
            <span v-else-if="lastFailed" class="failed" :aria-label="lastFailed">! </span>
            <span v-if="isMine(lastMessage) && (isGroup || !lastMark)">{{
              t('chat.youPrefix')
            }}</span>
            <span v-else-if="!isMine(lastMessage) && senderPrefix">{{ senderPrefix }}: </span>
            {{ lastMessagePreview }}
          </small>
          <small v-else-if="dialog.invite" class="invite">{{ invitePreview }}</small>
        </template>
      </AccountSummary>
    </button>
    <button
      v-if="dialog.unreadMentionId"
      type="button"
      class="mention"
      data-testid="chat-mention"
      :title="t('messenger.group.unreadMention')"
      :aria-label="t('messenger.group.unreadMention')"
      @click="openMention"
    >
      <b data-testid="chat-unread"
        >@<span v-if="dialog.unreadCount">{{
          dialog.unreadCount > 99 ? '99+' : dialog.unreadCount
        }}</span></b
      >
    </button>
    <b
      v-else-if="dialog.unreadCount"
      data-testid="chat-unread"
      :class="{ muted: (dialog.muted || onlyMentions) && !dialog.unreadMentionId }"
    >
      <span>{{ dialog.unreadCount > 99 ? '99+' : dialog.unreadCount }}</span>
    </b>
    <b v-else-if="dialog.hasUnread" class="dot" :aria-label="t('messenger.group.unread')" />
    <OrbitButton
      v-if="callAction"
      variant="soft"
      data-testid="call-shortcut"
      :icon-label="
        t(callAction === 'access' ? 'messenger.calls.accessRequest' : 'messenger.calls.missed')
      "
      @click="shortcut"
    >
      <PhoneIncoming v-if="callAction === 'access'" :size="18" /><PhoneMissed v-else :size="18" />
    </OrbitButton>
    <OrbitMenu compact :label="t('a11y.chatActions')" :items="menu" @select="action"
      ><Ellipsis :size="19"
    /></OrbitMenu>
    <ChatBlock v-if="block" :room-id="dialog.id" @close="block = false" />
    <OrbitDialog
      v-if="confirm"
      :open="true"
      :title="confirm.title"
      @update:open="confirm = undefined"
    >
      {{ confirm.content }}
      <template #actions>
        <OrbitButton variant="ghost" @click="confirm = undefined">{{
          confirm.cancelText
        }}</OrbitButton>
        <OrbitButton variant="danger" @click="apply">{{ confirm.okText }}</OrbitButton>
      </template>
    </OrbitDialog>
  </SC_Row>
</template>
