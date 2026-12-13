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
          :title="t('messenger.notSent')"
          :aria-label="t('messenger.notSent')"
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
          v-if="dialog.unreadCount > 0 && !menuOpen"
          data-testid="chat-unread"
          :class="{ muted: dialog.muted }"
        >
          {{ dialog.unreadCount > 99 ? '99+' : dialog.unreadCount }}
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
import { formatClock } from '@/helpers/common/date-formatter'
import { parseIpfsFileLink, parseIpfsNameLink } from '@/helpers/ipfs/ipfs-link'
import { supportReportPreview } from '../../lib/support-report-preview'
import { plainMentions } from '../../lib/mentions'
import { computed, h, ref, type Component } from 'vue'
import { vKeyActivate } from '@/helpers/a11y/key-activate'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import type { MenuActionItem } from '@/components/menu'
import { appToast } from '@/b-components/app-toast'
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
import { isMeshDialogId } from '@/mesh/ids'
import { isGroupDialog, isMeshTransport, type Dialog, type Message } from '../../types'
import { useAudioCallStore } from '../../store/audio-call-store'
import { useMessengerStore } from '../../store'
import { useMessengerChatStore } from '../../store/messenger-chat-store'
import { useMessengerArchiveStore } from '../../store/messenger-archive-store'
import { useMessengerScreenStore } from '../../store/messenger-screen-store'
import { archivableChatId } from '../../lib/archive-prefs'
import { seenMessageIds, type ReceiptRoom } from '../../store/messenger-chat-store/read-receipts'
import { matrixService } from '../../services/matrix-service'
import { chatUserName } from '../../helpers'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from '../../store/consts'
import { lastMessageMark } from './last-message-mark'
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

/** Диалог через радио: значок сети и подсказка, открытый ли это канал. */
const networkTitle = computed<string>(() => {
  const d = props.dialog
  if (!isMeshTransport(d.transport)) return ''
  const network = t(`mesh.networks.${d.transport}`)
  if (d.meshKind === 'room') return `${network} · ${t('mesh.chat.roomShort')}`
  if (d.meshKind === 'channel' && d.channelKind !== 'private') {
    return `${network} · ${t('mesh.chat.openChannel')}`
  }
  return network
})

const isGroup = computed<boolean>(() => isGroupDialog(props.dialog))

const calls = useAudioCallStore()
const callAction = computed(() =>
  !props.dialog.invite && !isGroup.value && !isMeshDialogId(props.dialog.id)
    ? calls.rowAction(props.dialog.id)
    : undefined
)

const groupTitle = computed<string>(() => {
  const g = props.dialog.group
  if (!g) return t('messenger.group.kind')
  const kind = g.isPublic ? t('messenger.group.kindPublic') : t('messenger.group.kind')
  return `${kind} · ${t('messenger.group.members', { n: g.memberCount }, g.memberCount)}`
})

/** «Без звука» — правило Matrix; у mesh-диалогов его нет. */
const canMute = computed<boolean>(() => !isMeshDialogId(props.dialog.id))

/** Сохранение переписки на устройстве — у комнат Matrix, в которые вступили. */
const archive = useMessengerArchiveStore()
const canArchive = computed<boolean>(
  () => archive.ready && archivableChatId(props.dialog.id) && !props.dialog.invite
)
const archived = computed<boolean>(() => archive.isArchived(props.dialog.id))

/** Сохранять ли этот чат — с подтверждением: это про то, что останется на устройстве. */
function onToggleArchive(): void {
  const on = !archived.value
  const name = props.dialog.partner.name
  const count = archive.stats[props.dialog.id]?.count ?? 0
  Modal.confirm({
    title: on
      ? t('messenger.archive.startTitle', { name })
      : t('messenger.archive.stopTitle', { name }),
    content: on
      ? archive.prefs.enabled
        ? t('messenger.archive.startText')
        : `${t('messenger.archive.startText')} ${t('messenger.archive.startOnlyThis')}`
      : count
        ? t('messenger.archive.stopTextSaved', { n: count })
        : t('messenger.archive.stopText'),
    okText: on ? t('messenger.archive.startOk') : t('messenger.archive.stopOk'),
    cancelText: t('messenger.cancel'),
    centered: true,
    onOk: () => archive.setChat(props.dialog.id, on),
  })
}

/** Фильтр входящих: прячет ли он этот чат и можно ли убрать чат в скрытые вручную. */
const screen = useMessengerScreenStore()
const screenReasonOf = computed(() => screen.reasonFor(props.dialog))
const canScreen = computed<boolean>(() => !!screen.subjectOf(props.dialog))

const screenedTitle = computed<string>(() => {
  switch (screenReasonOf.value) {
    case 'person':
      return t('messenger.screen.reasonPerson')
    case 'reputation':
      return t('messenger.screen.reasonReputation', { n: screen.prefs.reputation.below })
    case 'mark':
      return t('messenger.screen.reasonMark')
    default:
      return ''
  }
})

function onToggleScreen(): void {
  if (screenReasonOf.value) {
    screen.unhideChat(props.dialog)
    return
  }
  screen.hideChat(props.dialog)
  appToast.info({
    message: t('messenger.screen.hiddenToast', { name: props.dialog.partner.name }),
    description: t('messenger.screen.hiddenToastHint'),
  })
}

const chatStore = useMessengerChatStore()

/**
 * Последнее сообщение для строки. Своё, которое ещё уходит или не ушло, — если
 * оно новее последнего с сервера: голосовое грузилось, а в списке стояло
 * прошлое сообщение, будто ничего не отправляется.
 */
const lastMessage = computed<Message | undefined>(() => {
  const fromServer = props.dialog.lastMessage
  const local = chatStore.messages[props.dialog.id] ?? []
  for (let i = local.length - 1; i >= 0; i--) {
    const m = local[i]!
    if (m.status !== 'sending' && m.status !== 'failed') continue
    return !fromServer || m.timestamp >= fromServer.timestamp ? m : fromServer
  }
  return fromServer
})

/** В группе видно, кто написал последним: «Анна: привет». */
const senderPrefix = computed<string>(() => {
  const m = lastMessage.value
  if (!m || !isGroup.value) return ''
  if (isMeshTransport(m.transport)) return m.senderName || ''
  return chatUserName(m.senderId, store.userProfiles, m.senderName)
})

/** Этот диалог сейчас открыт в чат-комнате — подсвечиваем его в списке слева. */
const isActive = computed<boolean>(() => store.activeChatId === props.dialog.id)

// Превью последнего сообщения в списке. Для медиа показываем понятную метку
// («Аудио сообщение» и т.п.), а не сырой body — у аудио/медиа это имя файла или
// зашифрованная строка, и в списке она выглядела как набор букв.
const lastMessagePreview = computed<string>(() => {
  const m = lastMessage.value
  if (!m) return ''
  if (m.deleted) return t('messenger.history.deletedPreview')
  if (m.text === ENCRYPTED_MESSAGE_PLACEHOLDER) return t('messenger.history.undecryptable')
  switch (m.type) {
    case 'audio':
      return t('chat.audioMessage')
    case 'image':
      return t('chat.imageMessage')
    case 'video':
      return t('chat.videoMessage')
    case 'file':
      return t('chat.fileMessage')
    default: {
      // «Файл через IPFS» — ссылка с ключом: в списке имя файла, а не ссылка.
      const ipfsFile = parseIpfsFileLink(m.text)
      if (ipfsFile) return `📎 ${ipfsFile.name || t('messenger.ipfsCardNoName')}`
      if (parseIpfsNameLink(m.text)) return `🔗 ${t('messenger.ipnsCardTitle')}`
      // Сведения для поддержки: в списке подпись, а не JSON. Упоминания — «@имя».
      return (
        supportReportPreview(m.text) ??
        plainMentions(m.text, (address) => store.userProfiles[address]?.name)
      )
    }
  }
})

/** «Приглашение в чат», в группе — с тем, кто пригласил. */
const invitePreview = computed<string>(() => {
  const by = props.dialog.invite?.by
  if (!isGroup.value || !by) return t('messenger.history.invitePreview')
  return t('messenger.history.inviteGroupPreview', {
    name: chatUserName(by, store.userProfiles),
  })
})

function formatTime(timestamp?: number): string {
  return timestamp ? formatClock(timestamp) : ''
}

function isMine(message: Message): boolean {
  return message.senderId === 'me' || message.senderId === store.currentUser.id
}

/** Своё последнее сообщение прочитали — по квитанциям Matrix, как «✓✓» в переписке. */
const lastSeen = computed<boolean>(() => {
  const m = lastMessage.value
  if (!m || !m.id.startsWith('$') || isMeshDialogId(props.dialog.id)) return false
  // Пересчёт, когда пришла квитанция (слушатель Room.receipt).
  void chatStore.receiptsVersion[props.dialog.id]
  const client = matrixService.getClient()
  const room = client?.getRoom?.(props.dialog.id) as ReceiptRoom | null | undefined
  const myUserId = client?.getUserId?.() as string | undefined
  if (!room || !myUserId) return false
  try {
    return seenMessageIds(room, myUserId, [m], () => true).has(m.id)
  } catch {
    return false
  }
})

const lastMark = computed(() => {
  const m = lastMessage.value
  return m && isMine(m) && !m.deleted ? lastMessageMark(m, lastSeen.value, t) : null
})

const lastFailed = computed<boolean>(() => {
  const m = lastMessage.value
  return !!m && isMine(m) && m.status === 'failed'
})

/**
 * Закрепить сверху списка — комнаты Matrix, куда вступили: метка комнаты на
 * сервере (lib/chat-pins). У mesh-диалогов и приглашений её нет.
 */
const canPin = computed<boolean>(() => !isMeshDialogId(props.dialog.id) && !props.dialog.invite)
const pinned = computed<boolean>(() => props.dialog.pinned !== undefined)

function onTogglePinned(): void {
  void store.setDialogPinned(props.dialog.id, !pinned.value)
}

function onToggleMuted(): void {
  void store.setDialogMuted(props.dialog.id, !props.dialog.muted)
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
  mute: onToggleMuted,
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
