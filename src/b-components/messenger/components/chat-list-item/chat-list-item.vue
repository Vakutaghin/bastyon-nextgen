<template>
  <!-- Строка чата — ссылка: Tab доходит до неё, Enter и пробел открывают чат.
       Не role=button: у кнопки содержимое для диктора «сплющено», и «…» в строке пропадало. -->
  <SC_ListItem
    v-key-activate
    :class="{ active: isActive }"
    role="link"
    tabindex="0"
    :aria-current="isActive ? 'true' : undefined"
    data-testid="chat-row"
    :data-group="isGroup ? '' : undefined"
  >
    <SC_AvatarSlot>
      <GroupAvatar
        v-if="dialog.group"
        :src="dialog.partner.avatar"
        :name="dialog.partner.name"
        :member-ids="dialog.group.previewIds"
        :size="48"
        badge
      />
      <Avatar
        v-else
        :src="dialog.partner.avatar"
        :alt="dialog.partner.name || dialog.partner.id"
        :fallback-text="dialog.partner.name || dialog.partner.id"
        :size="48"
        :verified="dialog.partner.verified"
        :mark="dialog.partner.mark"
        shape="circle"
      />
    </SC_AvatarSlot>

    <SC_Info>
      <SC_Name>
        <!-- Переписка на несколько человек — значок у названия, как в прежнем клиенте. -->
        <SC_GroupMark v-if="isGroup" :title="groupTitle" :aria-label="groupTitle">
          <TeamOutlined />
        </SC_GroupMark>
        <SC_NameText>{{ dialog.partner.name }}</SC_NameText>
        <SC_NetworkMark v-if="networkTitle" :title="networkTitle" :aria-label="networkTitle">
          <RadioTowerIcon />
        </SC_NetworkMark>
        <SC_MutedMark v-if="onlyMentions" :title="t('messenger.notifyMentions')">
          <AtSign :size="14" :aria-label="t('messenger.notifyMentions')" />
        </SC_MutedMark>
        <SC_MutedMark
          v-if="dialog.muted"
          :title="t('messenger.notifyMuted')"
          :aria-label="t('messenger.notifyMuted')"
        >
          <BellOffOutlined />
        </SC_MutedMark>
        <!-- Спрятан фильтром входящих, а виден — глазом в шапке. -->
        <SC_MutedMark
          v-if="screenedTitle"
          data-testid="screened-mark"
          :title="screenedTitle"
          :aria-label="screenedTitle"
        >
          <EyeOffIcon />
        </SC_MutedMark>
      </SC_Name>

      <SC_CallHint
        v-if="callAction"
        type="button"
        :class="callAction"
        data-testid="chat-call-hint"
        @click="calls.shortcut = { room: dialog.id, target: callAction }"
      >
        <PhoneIncomingIcon v-if="callAction === 'access'" />
        <PhoneMissedIcon v-else />
        {{
          t(callAction === 'access' ? 'messenger.calls.accessRequest' : 'messenger.calls.missed')
        }}
      </SC_CallHint>
      <SC_LastMessage v-if="lastMessage">
        <!-- Своё сообщение: галочка, как в переписке. В личном чате она и говорит,
             что сообщение ваше, — «Вы:» остаётся только в группах. -->
        <SC_ListTick
          v-if="lastMark"
          data-testid="last-mark"
          role="img"
          :class="{ done: lastMark.done }"
          :title="lastMark.title"
          :aria-label="lastMark.title"
          :data-mark="lastMark.mark"
        >
          <DeliveryTicks :mark="lastMark.mark" />
        </SC_ListTick>
        <SC_ListFailed
          v-else-if="lastFailed"
          data-testid="last-mark"
          :title="lastFailed"
          :aria-label="lastFailed"
          >!</SC_ListFailed
        >
        <span v-if="isMine(lastMessage) && (isGroup || !lastMark)">{{ t('chat.youPrefix') }}</span>
        <SC_SenderPrefix v-else-if="!isMine(lastMessage) && senderPrefix"
          >{{ senderPrefix }}:</SC_SenderPrefix
        >
        {{ lastMessagePreview }}
      </SC_LastMessage>
      <!-- Приглашение: до вступления ленты нет, раньше строка была пустой. -->
      <SC_LastMessage v-else-if="dialog.invite" data-testid="invite-preview">
        {{ invitePreview }}
      </SC_LastMessage>
    </SC_Info>

    <SC_Meta>
      <SC_Time v-if="lastMessage">
        {{ formatTime(lastMessage.timestamp) }}
      </SC_Time>
      <SC_Time v-else-if="dialog.invite && dialog.createdAt">
        {{ formatTime(dialog.createdAt) }}
      </SC_Time>

      <SC_MenuWrap>
        <SC_Badge
          v-if="(dialog.unreadCount || dialog.unreadMentionId) && !menuOpen"
          data-testid="chat-unread"
          :class="{ muted: (dialog.muted || onlyMentions) && !dialog.unreadMentionId }"
        >
          <button
            v-if="dialog.unreadMentionId"
            type="button"
            @keydown.stop
            @click="prepareMentionJump"
            data-testid="chat-mention"
            :title="t('messenger.group.unreadMention')"
            :aria-label="t('messenger.group.unreadMention')"
          >
            @
          </button>
          <span v-if="dialog.unreadCount">{{
            dialog.unreadCount > 99 ? '99+' : dialog.unreadCount
          }}</span>
        </SC_Badge>
        <SC_UnreadDot
          v-else-if="dialog.hasUnread && !menuOpen"
          :title="t('messenger.group.unread')"
          :aria-label="t('messenger.group.unread')"
        />
        <SC_PinMark
          v-else-if="pinned && !menuOpen"
          data-testid="chat-pinned-mark"
          role="img"
          :title="t('messenger.pinnedMark')"
          :aria-label="t('messenger.pinnedMark')"
        >
          <PushpinOutlined />
        </SC_PinMark>

        <RowMenu
          v-model:open="menuOpen"
          :items="menuItems"
          :label="t('a11y.chatActions')"
          @select="onMenu"
        />
      </SC_MenuWrap>
    </SC_Meta>

    <Teleport to="body">
      <SC_ConfirmOverlay v-if="showConfirm" @click="showConfirm = false">
        <SC_ConfirmDialog @click.stop>
          <template v-if="dialog.group">
            <SC_ConfirmTitle>{{ t('messenger.group.leaveConfirmTitle') }}</SC_ConfirmTitle>
            <SC_ConfirmText>
              {{ t('messenger.group.leaveConfirmText', { name: dialog.partner.name }) }}
            </SC_ConfirmText>
          </template>
          <template v-else>
            <SC_ConfirmTitle>{{ t('chat.deleteDialogConfirmTitle') }}</SC_ConfirmTitle>
            <SC_ConfirmText>
              {{ t('chat.deleteDialogConfirmText', { name: dialog.partner.name }) }}
            </SC_ConfirmText>
          </template>
          <SC_ConfirmText v-if="archive.hasCopy(dialog.id)">
            {{ t('messenger.archive.deleteWithChat') }}
          </SC_ConfirmText>
          <SC_ConfirmButtons>
            <SC_CancelBtn @click="showConfirm = false">{{ t('chat.cancel') }}</SC_CancelBtn>
            <SC_ConfirmDeleteBtn @click="confirmDelete">
              {{ dialog.group ? t('messenger.group.leave') : t('chat.delete') }}
            </SC_ConfirmDeleteBtn>
          </SC_ConfirmButtons>
        </SC_ConfirmDialog>
      </SC_ConfirmOverlay>
    </Teleport>
  </SC_ListItem>
</template>

<script setup lang="ts">
import { AtSign } from '@lucide/vue'
import type { Dialog } from '@/features/messenger/types'
import { useMessengerStore } from '@/features/messenger/store'
import { useChatRow } from '@/features/messenger/list/use-chat-row'
import { computed, h, ref, type Component } from 'vue'
import { vKeyActivate } from '@/helpers/a11y/key-activate'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import type { MenuActionItem } from '@/components/menu'

import Avatar from '@/components/avatar/avatar.vue'
import {
  PhoneIncomingIcon,
  PhoneMissedIcon,
  BellOffOutlined,
  BellOutlined,
  DeleteOutlined,
  DeviceCopyIcon,
  EyeOffIcon,
  EyeOutlined,
  LogoutOutlined,
  PushpinOutlined,
  RadioTowerIcon,
  TeamOutlined,
  UnpinOutlined,
} from '@/components/icons'
import GroupAvatar from '../group-avatar/group-avatar.vue'
import DeliveryTicks from '../message-item/delivery-ticks.vue'
import RowMenu from './row-menu.vue'
import {
  SC_CallHint,
  SC_AvatarSlot,
  SC_GroupMark,
  SC_ListFailed,
  SC_ListTick,
  SC_MutedMark,
  SC_NameText,
  SC_SenderPrefix,
  SC_UnreadDot,
  SC_ListItem,
  SC_Info,
  SC_Name,
  SC_LastMessage,
  SC_Meta,
  SC_Time,
  SC_Badge,
  SC_MenuWrap,
  SC_ConfirmOverlay,
  SC_ConfirmDialog,
  SC_ConfirmTitle,
  SC_ConfirmText,
  SC_ConfirmButtons,
  SC_CancelBtn,
  SC_ConfirmDeleteBtn,
  SC_NetworkMark,
  SC_PinMark,
} from './styled'

const props = defineProps<{ dialog: Dialog }>()
const { t } = useI18n()
const store = useMessengerStore()

const menuOpen = ref(false)
const showConfirm = ref(false)

const {
  networkTitle,
  isGroup,
  calls,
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
  isActive,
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
function onToggleArchive() {
  Modal.confirm({ ...archiveConfirm(), centered: true })
}
const icon = (c: Component) => () => h(c)

const menuItems = computed<MenuActionItem[]>(() => {
  const d = props.dialog
  const out: MenuActionItem[] = []
  if (canPin.value) {
    out.push({
      key: 'pin',
      label: pinned.value ? t('messenger.unpinChat') : t('messenger.pinChat'),
      icon: icon(pinned.value ? UnpinOutlined : PushpinOutlined),
    })
  }
  if (d.group) {
    out.push({
      key: 'members',
      label: t('messenger.group.showMembers'),
      icon: icon(TeamOutlined),
    })
  }
  if (canMute.value) {
    out.push({
      key: 'mute',
      label: d.muted ? t('messenger.notifyOn') : t('messenger.notifyOff'),
      icon: icon(d.muted ? BellOutlined : BellOffOutlined),
    })
  }
  if (canSetMentions.value) {
    out.push({
      key: 'mentions',
      label: mentionsLabel.value,
      icon: icon(onlyMentions.value ? BellOutlined : AtSign),
    })
  }
  if (canScreen.value) {
    out.push({
      key: 'screen',
      label: screenReasonOf.value ? t('messenger.screen.unhide') : t('messenger.screen.hide'),
      icon: icon(screenReasonOf.value ? EyeOutlined : EyeOffIcon),
    })
  }
  if (canArchive.value) {
    out.push({
      key: 'archive',
      label: archived.value ? t('messenger.archive.menuStop') : t('messenger.archive.menuStart'),
      icon: icon(DeviceCopyIcon),
    })
  }
  out.push({
    key: 'delete',
    label: d.group ? t('messenger.group.leave') : t('chat.deleteDialog'),
    icon: icon(d.group ? LogoutOutlined : DeleteOutlined),
    danger: true,
  })
  return out
})

const MENU_ACTIONS: Record<string, () => void> = {
  pin: onTogglePinned,
  members: () => store.openGroupInfo(props.dialog.id),
  mute: toggleMuted,
  mentions: toggleMentions,
  screen: onToggleScreen,
  archive: onToggleArchive,
  delete: () => (showConfirm.value = true),
}

function onMenu(key: string): void {
  MENU_ACTIONS[key]?.()
}

function confirmDelete(): void {
  showConfirm.value = false
  store.deleteDialog(props.dialog.id)
}
</script>
