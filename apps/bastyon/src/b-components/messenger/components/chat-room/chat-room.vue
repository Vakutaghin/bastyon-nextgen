<template>
  <SC_ChatRoomContainer ref="containerRef" :data-drag="composer?.isDragging">
    <!-- Чат с поддержкой: сведения о приложении одной кнопкой (закреплена над перепиской). -->
    <SupportReportBar
      v-if="
        !inviteMode &&
        !pendingInvite &&
        isSupportChat &&
        activeRoomId &&
        !meshRoute?.viaMesh &&
        !meshRoute?.blocked
      "
      :chat-id="activeRoomId"
    />

    <!-- Растягивается до панели ввода: поле ввода внизу окна, как в переписке. -->
    <SC_InviteBody v-if="inviteMode">
      <SC_PartnerInfoCard>
        <SC_PartnerHeader>
          <SC_PartnerAvatar>
            <img
              v-if="partnerAvatar && !avatarLoadFailed"
              :src="partnerAvatar"
              :alt="t('messenger.partnerAvatarAlt', { name: partnerName })"
              @error="onAvatarError"
            />

            <span v-else class="avatar-fallback">{{ partnerInitial }}</span>
          </SC_PartnerAvatar>

          <SC_PartnerName>{{ partnerName }}</SC_PartnerName>
        </SC_PartnerHeader>

        <SC_PartnerStats>
          <SC_StatItem>
            <SC_StatLabel>{{ t('messenger.reputation') }}</SC_StatLabel>
            <SC_StatValue>{{ reputation }}</SC_StatValue>
          </SC_StatItem>

          <SC_StatItem>
            <SC_StatLabel>{{ t('messenger.subscribers') }}</SC_StatLabel>
            <SC_StatValue>{{ subscribersCount }}</SC_StatValue>
          </SC_StatItem>

          <SC_StatItem>
            <SC_StatLabel>{{ t('messenger.subscriptions') }}</SC_StatLabel>
            <SC_StatValue>{{ subscribesCount }}</SC_StatValue>
          </SC_StatItem>
        </SC_PartnerStats>
      </SC_PartnerInfoCard>

      <!-- Комната создаётся первым сообщением: пустой чат-приглашение у
           собеседника появлялся, даже если ему так ничего и не написали. -->
      <SC_FirstMessageHint>
        {{ t('messenger.firstMessageHint', { name: partnerName }) }}
      </SC_FirstMessageHint>
    </SC_InviteBody>

    <!-- Нас пригласили: принять или отклонить. До вступления ленты нет. -->
    <ChatInvite
      v-else-if="pendingInvite && activeRoomId"
      :chat-id="activeRoomId"
      :dialog="store.activeDialog"
      :inviter-id="pendingInvite.by"
    />

    <!-- Заставка — только пока показать нечего. Отправленное за это время
         встаёт в ленту внизу, история догружается над ним. -->
    <template v-else-if="isLoading && !messages?.length">
      <SC_ChatRoomLoader>
        <SC_ChatRoomSpinner />
        <SC_ChatRoomLoaderText>{{ t('messenger.loadingMessages') }}</SC_ChatRoomLoaderText>
      </SC_ChatRoomLoader>
    </template>

    <template v-else>
      <!-- Шапка окна и полноэкранная шапка получают одни и те же действия.
           Их состояние живет вместе с перепиской и сбрасывается при смене чата. -->
      <Teleport defer v-if="activeRoomId" :to="toolsTarget || 'body'" :disabled="!toolsTarget">
        <ChatRoomTools
          :key="activeRoomId"
          :room-id="activeRoomId"
          :direct="isDirectChat"
          :can-search="!!messages?.length"
          :search-open="searchOpen"
          @toggle-search="toggleSearch"
        />
      </Teleport>
      <RoomSearch
        v-model:open="searchOpen"
        :navigation="navigation"
        :active-room-id="activeRoomId"
        :is-group-chat="isGroupChat"
        :has-messages="!!messages?.length"
      />
      <!-- Ключи шифрования собеседника отличаются от закреплённых при первом
           контакте (TOFU, аудит P3-3): возможная подмена нодой. Показываем,
           пока пользователь явно не примет новые ключи. -->
      <SC_KeyChangedBanner v-if="partnerKeyChanged" role="alert">
        <SC_KeyChangedText>{{ t('messenger.keyChangedBanner') }}</SC_KeyChangedText>
        <SC_KeyChangedAccept type="button" @click="acceptPartnerKeys">
          {{ t('messenger.keyChangedAccept') }}
        </SC_KeyChangedAccept>
      </SC_KeyChangedBanner>

      <!-- Пустой чат: почему — кто и когда его создал, стёр ли сервер переписку. -->
      <ChatHistoryNote
        v-if="!messages || messages.length === 0"
        :history="store.activeHistory"
        empty
        @retry="retryHistory"
      />

      <MessageList
        ref="listRef"
        :messages="messages"
        :seen-ids="seenIds"
        :history="store.activeHistory"
        :loading="isLoading"
        :selection="selection"
        :focus-id="searchCurrentId"
        :highlight="searchTokens"
        :flash-id="jumpFlashId"
        :return-id="jumpReturnTo"
        quote-links
        @load-more="emit('load-more')"
        @reply="onReplyTo"
        @retry="retryHistory"
        @open-reply="jump.toReply"
        @back="jump.back"
        @returned="jump.forgetReturn"
      />
    </template>

    <SC_ReplyBanner v-if="replyingTo && !selection.active" data-testid="reply-banner">
      <SC_ReplyBannerBar />
      <SC_ReplyBannerBody>
        <SC_ReplyBannerTitle>
          {{ t('messenger.replyingTo') }} {{ replyPreviewName }}
        </SC_ReplyBannerTitle>
        <SC_ReplyBannerText>{{ replyPreviewText }}</SC_ReplyBannerText>
      </SC_ReplyBannerBody>
      <SC_ReplyBannerClose type="button" :aria-label="t('messenger.cancel')" @click="cancelReply">
        ×
      </SC_ReplyBannerClose>
    </SC_ReplyBanner>

    <!-- Записывает голосовое — важнее, чем «печатает»: показываем его. -->
    <SC_TypingIndicator v-if="recordingName" data-testid="recording-indicator">
      {{ t('messenger.recordingNamed', { name: recordingName }) }}
    </SC_TypingIndicator>
    <SC_TypingIndicator v-else-if="isTyping">
      {{ typingName ? t('messenger.typingNamed', { name: typingName }) : t('messenger.typing') }}
    </SC_TypingIndicator>

    <MeshAddresses v-if="!inviteMode && !pendingInvite && store.meshAddresses?.length" />
    <MeshRouteBar
      v-if="meshRoute && !inviteMode"
      :route="meshRoute"
      @toggle="activeRoomId && store.toggleMeshRoute(activeRoomId)"
    />

    <!-- Выделены сообщения — вместо поля ввода их действия, как в Telegram. -->
    <MessageSelectionBar
      v-if="selection.active && !pendingInvite"
      :selection="selection"
      :messages="messages"
      @reply="onReplyTo"
    />

    <!-- Спрятано, а не убрано: черновик, высота поля и диктовка остаются. -->
    <SC_SearchStatus v-if="!inviteMode && store.activeDialog?.peerLeft" role="status">
      <span>{{ t('messenger.peerLeft') }}</span>
      <SC_SearchStatusAction type="button" :disabled="reinviting" @click="reinvite">
        {{ t('messenger.reinvite') }}
      </SC_SearchStatusAction>
    </SC_SearchStatus>
    <RoomComposer
      v-else
      ref="composer"
      v-model:reply="replyingTo"
      :invite-mode="inviteMode"
      :focus-on-open="focusOnOpen"
      :pending="!!pendingInvite"
      :selecting="selection.active"
      :container="containerRef"
      :can-send-pkoin="canSendPkoin"
      @pkoin="openPkoinModal"
      @send="emit('send', $event)"
    />
    <PkoinTransferModal
      v-if="canSendPkoin && pkoinPartnerAddress"
      :key="activeChatIdForPkoin"
      :open="pkoinModalOpen"
      :chat-id="activeChatIdForPkoin"
      :to-address="pkoinPartnerAddress"
      @close="closePkoinModal"
      @sent="onPkoinSent"
    />
  </SC_ChatRoomContainer>
</template>

<script setup lang="ts">
import { useRoomNavigation } from '@/features/messenger/room/use-room-navigation'
import ChatRoomTools from './chat-room-tools.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { isMeshDialogId } from '@/mesh/ids'
import { debugLog } from '@/helpers/common/debug-log'
import { appToast } from '@/services/toast/app-toast'
import type { Message } from '@/features/messenger/types'
import { matrixService } from '@/features/messenger/services/matrix-service'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { useTypingIndicator } from './use-typing-indicator'
import { useReadReceipts } from '@/features/messenger/room/use-read-receipts'
import MessageList from '../message-list/message-list.vue'
import { useMessageSelection } from '@/features/messenger/room/use-message-selection'
import MessageSelectionBar from '../message-selection-bar/message-selection-bar.vue'
import ChatHistoryNote from '../chat-history-note/chat-history-note.vue'
import ChatInvite from '../chat-invite/chat-invite.vue'
import { plainMentions } from '@/features/messenger/lib/mentions'
import PkoinTransferModal from '../pkoin-transfer-modal/pkoin-transfer-modal.vue'
import { useMessengerStore } from '@/features/messenger/store'
import { chatUserName } from '@/features/messenger/helpers'
import { useMessengerProfileCache } from '@/features/messenger/store/messenger-profile-cache'
import { usePartnerInfo } from '@/features/messenger/room/use-partner-info'
import MeshAddresses from './mesh-addresses.vue'
import MeshRouteBar from './mesh-route-bar.vue'
import SupportReportBar from '../support-report/support-report-bar.vue'
import { useSupportChat } from '@/features/messenger/room/use-support-chat'
import { supportReportPreview } from '@/features/messenger/lib/support-report-preview'
import { useMessengerPrivacyStore } from '@/features/messenger/store/messenger-privacy-store'
import {
  SC_StatItem,
  SC_StatLabel,
  SC_StatValue,
} from '@/b-components/profile/profile-sidebar/styled'

import RoomSearch from './room-search.vue'
import RoomComposer from './room-composer.vue'
import { useRecordingIndicator } from '@/features/messenger/room/use-recording-signal'
import {
  SC_ChatRoomContainer,
  SC_InviteBody,
  SC_PartnerInfoCard,
  SC_PartnerHeader,
  SC_PartnerAvatar,
  SC_PartnerName,
  SC_PartnerStats,
  SC_FirstMessageHint,
  SC_ChatRoomLoader,
  SC_ChatRoomSpinner,
  SC_ChatRoomLoaderText,
  SC_KeyChangedBanner,
  SC_KeyChangedText,
  SC_KeyChangedAccept,
  SC_ReplyBanner,
  SC_ReplyBannerBar,
  SC_ReplyBannerBody,
  SC_ReplyBannerTitle,
  SC_ReplyBannerText,
  SC_ReplyBannerClose,
  SC_TypingIndicator,
  SC_SearchStatus,
  SC_SearchStatusAction,
} from './styled'
const props = withDefaults(
  defineProps<{
    messages: Message[]
    toolsTarget?: string
    /** Режим приглашения: карточка + «Начать чат». Только при открытии из профиля/поста. */
    inviteMode?: boolean
    /** Загрузка сообщений диалога (показываем прелоадер вместо списка). */
    isLoading?: boolean
    /** Окно чата на компьютере: курсор сразу в поле ввода. На телефоне — нет, иначе выскочит клавиатура. */
    focusOnOpen?: boolean
  }>(),
  { inviteMode: false, isLoading: false, focusOnOpen: false }
)

const emit = defineEmits<{
  send: [text: string]
  'load-more': []
}>()

const store = useMessengerStore()

const uiStore = useMessengerUiStore()
const { t } = useI18n()

// Активная комната + typing-индикатор собеседника.
const activeRoomId = computed<string | null>(() => uiStore.activeChatId)
const isGroupChat = computed<boolean>(() => !!store.activeDialog?.group)
const isDirectChat = computed(
  () => !!activeRoomId.value && !isGroupChat.value && !isMeshDialogId(activeRoomId.value)
)
const privacy = useMessengerPrivacyStore()
// Приглашение, ещё не принятое: из списка или, если списка ещё нет, из комнаты.
const pendingInvite = computed<{ by: string } | null>(() => {
  if (props.inviteMode) return null
  // «Принимать сразу»: пока чат вступает, вместо окна — загрузка ленты.
  if (privacy.prefs.acceptInvites && uiStore.isMessagesLoading) return null
  const invite = store.activeDialog?.invite
  if (invite) return invite
  const by = store.activeHistory?.invitedBy
  return by ? { by } : null
})
const reinviting = ref(false)
async function reinvite(): Promise<void> {
  const dialog = store.activeDialog
  if (reinviting.value || !dialog?.peerLeft || dialog.id !== activeRoomId.value) return
  reinviting.value = true
  try {
    if (!(await matrixService.reinviteDirectPeer(dialog.id, dialog.partner.id))) {
      appToast.error({ message: t('messenger.chatNotReady') })
    }
    await store.loadDialogs(true)
  } catch {
    appToast.error({ message: t('messenger.reinviteFailed') })
  } finally {
    reinviting.value = false
  }
}
const { isTyping, typingName } = useTypingIndicator(activeRoomId)
const { recordingName } = useRecordingIndicator(activeRoomId)
const { seenIds } = useReadReceipts(activeRoomId)

// --- Поиск по переписке (use-room-search, use-history-search) ---
const listRef = ref<InstanceType<typeof MessageList> | null>(null)
const containerRef = ref<HTMLElement | null>(null)
const composer = ref<InstanceType<typeof RoomComposer> | null>(null)
const searchOpen = ref(false)
function closeSearch() {
  searchOpen.value = false
  roomSearch.clear()
}
function toggleSearch() {
  if (searchOpen.value) closeSearch()
  else searchOpen.value = true
}
const navigation = useRoomNavigation(
  activeRoomId,
  () => props.messages,
  () => !props.inviteMode && !pendingInvite.value,
  async (id) => (await listRef.value?.scrollToMessage?.(id)) ?? false
)

const { roomSearch, searchTokens, searchCurrentId, jump, jumpFlashId, jumpReturnTo } = navigation
// --- Ответ на сообщение (reply) ---
const replyingTo = ref<Message | null>(null)
const replyPreviewName = computed<string>(() => {
  const m = replyingTo.value
  if (!m) return ''
  if (m.senderId === 'me' || m.senderId === store.currentUser.id) return m.senderName || ''
  return chatUserName(m.senderId, store.userProfiles, m.senderName)
})
const replyPreviewText = computed<string>(() => {
  const m = replyingTo.value
  if (!m) return ''
  // Для медиа показываем тип-плейсхолдер, для текста — обрезанный текст.
  if (m.type && m.type !== 'text') return `[${m.type}]`
  return (
    supportReportPreview(m.text || '') ??
    plainMentions(m.text || '', (address) => store.userProfiles[address]?.name).slice(0, 80)
  )
})
function onReplyTo(message: Message): void {
  replyingTo.value = message
  composer.value?.focusInput()
}
function cancelReply(): void {
  replyingTo.value = null
}

// Выделение сообщений (message-list, message-selection-bar).
const selection = useMessageSelection()

// Сброс поиска, переходов, ответа и выделения при смене диалога.
watch(activeRoomId, () => {
  closeSearch()
  jump.reset()
  replyingTo.value = null
  selection.clear()
})

// Сообщение выбрали в поиске по всем чатам: когда лента этого чата собралась,
// встаём на нём с тем же запросом. После сброса выше — он для смены чата.
watch(
  () => [activeRoomId.value, uiStore.searchJump, props.isLoading] as const,
  async ([chatId, jump, loading]) => {
    if (!jump || jump.chatId !== chatId || loading || props.inviteMode) return
    uiStore.searchJump = null
    await nextTick()
    if (activeRoomId.value === jump.chatId) {
      searchOpen.value = true
      roomSearch.openAt(jump.query, jump.message)
    }
  },
  { immediate: true, flush: 'post' }
)

// Карточка собеседника в invite-режиме.
const {
  partnerName,
  partnerAvatar,
  partnerInitial,
  avatarLoadFailed,
  reputation,
  subscribersCount,
  subscribesCount,
  onAvatarError,
} = usePartnerInfo(store)
function retryHistory(): void {
  if (activeRoomId.value) void store.loadMessages(activeRoomId.value)
}
/** mesh-маршрут собеседника (он поделился адресом Reticulum). */
const meshRoute = computed(() => store.activeMeshRoute)

// === PKOIN-донат (только для личных чатов). ===
const activeChatIdForPkoin = computed<string>(() => store.activeChatId || '')
const pkoinPartnerAddress = computed<string | null>(() => {
  if (!store.activeChatId) return null
  return store.getDirectPartnerAddress(store.activeChatId)
})
const canSendPkoin = computed<boolean>(
  () => !!pkoinPartnerAddress.value && !meshRoute.value?.viaMesh && !meshRoute.value?.blocked
)
const { isSupportChat } = useSupportChat(() => pkoinPartnerAddress.value)

// === Смена ключей собеседника (TOFU, P3-3). ===
const profileCache = useMessengerProfileCache()
const partnerKeyChanged = computed<boolean>(() => {
  const addr = pkoinPartnerAddress.value
  return !!addr && !!profileCache.changedKeyPeers[addr]
})
function acceptPartnerKeys(): void {
  if (pkoinPartnerAddress.value) profileCache.acceptChangedKeys(pkoinPartnerAddress.value)
}
const pkoinModalOpen = ref(false)
watch([activeChatIdForPkoin, pkoinPartnerAddress, canSendPkoin], closePkoinModal)

function openPkoinModal(): void {
  pkoinModalOpen.value = true
}
function closePkoinModal(): void {
  pkoinModalOpen.value = false
}
function onPkoinSent(txid: string): void {
  debugLog('[ChatRoom] PKOIN transaction sent:', txid)
}
</script>
