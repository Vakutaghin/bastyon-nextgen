<template>
  <SC_ChatRoomContainer>
    <SC_MeshInfoBar>
      <SC_MeshInfoIcon><RadioTowerIcon /></SC_MeshInfoIcon>
      <SC_MeshInfoText>
        <span v-if="recipient" dir="ltr">{{ recipient }}<br /></span>
        {{ networkName }} ·
        <SC_MeshOpenWarning v-if="isOpenChannel">{{ securityText }}</SC_MeshOpenWarning>
        <template v-else>{{ securityText }}</template>
      </SC_MeshInfoText>
      <SC_MeshRadioState
        v-if="!blocked && !canSend && !dialog?.unverified && !dialog?.pendingPublicKey"
      >
        {{ radioStateText }}
        <SC_MeshConnectButton type="button" @click="goToMesh">
          {{ t('mesh.chat.connect') }}
        </SC_MeshConnectButton>
      </SC_MeshRadioState>
      <SC_MeshConnectButton v-if="recipient" type="button" @click="toggleBlock">{{
        t(blocked ? 'messenger.unblockUser' : 'messenger.blockUser')
      }}</SC_MeshConnectButton>
      <VoiceFormat
        v-if="network === 'lxmf' && voiceAvailable && !dialog?.unverified"
        v-model="voiceFormat"
        :disabled="voiceBusy || recording || sending"
      />
      <ChatExport :key="dialogId" :room-id="dialogId" />
    </SC_MeshInfoBar>

    <MeshKeyWarning :id="dialogId" />
    <SC_ChatRoomEmptyHint v-if="messages.length === 0">
      {{ t('mesh.chat.emptyHint', { limit }) }}
    </SC_ChatRoomEmptyHint>

    <MessageList
      @load-more="meshChat.loadOlder(dialogId)"
      :messages="messages"
      :selection="selection"
      @reply="onReplyTo"
    />

    <SC_ReplyBanner v-if="replyingTo && !selection.active">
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
    <SC_MeshConnectButton
      v-if="network === 'lxmf' && replyingTo && !selection.active"
      type="button"
      :disabled="sending"
      @click="insertQuote"
      >{{ t('mesh.route.quote') }}</SC_MeshConnectButton
    >

    <!-- Выделены сообщения — вместо поля ввода их действия. -->
    <MessageSelectionBar
      v-if="selection.active"
      :selection="selection"
      :messages="messages"
      @reply="onReplyTo"
    />

    <SC_MessageInputArea
      :data-lxmf="network === 'lxmf'"
      v-show="!selection.active && !dialog?.unverified"
    >
      <EmojiPicker v-if="showEmojiPicker" @select="onEmojiSelect" />

      <!-- Вложения — только LXMF: у радио-сетей на них нет места в пакете. -->
      <AttachmentPanel
        v-if="network === 'lxmf'"
        :title="t('mesh.chat.attach')"
        @pick-files="sendFiles"
      />
      <SC_EmojiToggleButton
        v-if="network === 'lxmf'"
        type="button"
        :aria-label="t('mesh.chat.paper')"
        :title="t('mesh.chat.paper')"
        :disabled="!canSend || sending"
        @click="sendPaper"
      >
        🧾
      </SC_EmojiToggleButton>
      <SC_EmojiToggleButton
        v-if="network === 'lxmf' && voiceAvailable"
        type="button"
        :aria-label="voiceTitle"
        :title="voiceTitle"
        :disabled="!canSend || sending || voiceBusy"
        @click="recording ? stopVoice() : startVoice()"
      >
        {{ recording ? '■' : '🎤' }}
      </SC_EmojiToggleButton>
      <template v-if="recording">
        <SC_ByteCounter :over="false" :blocked="false" aria-live="polite">
          {{ voiceTime }}
        </SC_ByteCounter>
        <SC_EmojiToggleButton
          type="button"
          :aria-label="t('mesh.chat.voiceCancel')"
          :title="t('mesh.chat.voiceCancel')"
          @click="cancelVoice"
        >
          ✕
        </SC_EmojiToggleButton>
      </template>

      <SC_MessageInput
        :ref="setInputRef"
        v-model="inputValue"
        :placeholder="t('mesh.chat.placeholder')"
        :aria-label="t('mesh.chat.placeholder')"
        rows="1"
        @keydown="onKeydown"
        @input="handleInput"
      />

      <SC_EmojiToggleButton :aria-label="t('messenger.openEmojiPicker')" @click="toggleEmojiPicker">
        <SmileOutlined />
      </SC_EmojiToggleButton>

      <SC_ByteCounter
        v-if="inputValue.trim()"
        :over="parts > 1"
        :blocked="tooLong"
        aria-live="polite"
      >
        {{ counterText }}
      </SC_ByteCounter>

      <SC_SendButton
        :disabled="!canSubmit"
        :aria-label="t('messenger.sendMessage')"
        :title="sendTitle"
        @click="submit"
      >
        <SendOutlined />
      </SC_SendButton>
    </SC_MessageInputArea>

    <PaperMessageDialog v-if="paperUri" :uri="paperUri" @close="paperUri = null" />
  </SC_ChatRoomContainer>
</template>

<script setup lang="ts">
import VoiceFormat from '@/ui/mesh-voice/voice-format.vue'
import ChatExport from '../chat-room/chat-export.vue'
/**
 * Чат через mesh-сети (Meshtastic, MeshCore, Reticulum). Отдельно от
 * ChatRoom: «печатает» и прочтений нет, зато есть предел в байтах и радио
 * (узел), которое может быть не подключено. Вложения, бумажные сообщения и
 * голосовые — только в LXMF.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { RadioTowerIcon, SendOutlined, SmileOutlined } from '@/components/icons'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import MessageList from '../message-list/message-list.vue'
import { useMessageSelection } from '@/features/messenger/room/use-message-selection'
import MessageSelectionBar from '../message-selection-bar/message-selection-bar.vue'
import AttachmentPanel from '../attachment-panel/attachment-panel.vue'
import PaperMessageDialog from './paper-message-dialog.vue'
import EmojiPicker from '../emoji-picker/emoji-picker.vue'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import type { Message } from '@/features/messenger/types'
import {
  SC_ChatRoomContainer,
  SC_ChatRoomEmptyHint,
  SC_EmojiToggleButton,
  SC_MessageInput,
  SC_MessageInputArea,
  SC_ReplyBanner,
  SC_ReplyBannerBar,
  SC_ReplyBannerBody,
  SC_ReplyBannerClose,
  SC_ReplyBannerText,
  SC_ReplyBannerTitle,
  SC_SendButton,
} from '../chat-room/styled'
import {
  SC_ByteCounter,
  SC_MeshConnectButton,
  SC_MeshInfoBar,
  SC_MeshInfoIcon,
  SC_MeshInfoText,
  SC_MeshOpenWarning,
  SC_MeshRadioState,
} from './styled'

const props = defineProps<{ dialogId: string }>()

import MeshKeyWarning from './mesh-key-warning.vue'
import { useMeshComposer } from '@/features/messenger/room/use-mesh-composer'
const router = useRouter()
const ui = useMessengerUiStore()
const meshChat = useMeshChatStore()
const replyingTo = ref<Message | null>(null)
const reply = computed({
  get: () => replyingTo.value?.id || '',
  set: (id: string) => {
    if (!id) replyingTo.value = null
  },
})
const {
  t,
  insertQuote,
  networkName,
  network,
  dialog,
  recipient,
  blocked,
  toggleBlock,
  securityText,
  isOpenChannel,
  canSend,
  radioStateText,
  limit,
  inputValue,
  showEmojiPicker,
  handleInput,
  toggleEmojiPicker,
  onEmojiSelect,
  focusInput,
  setInputRef,
  tooLong,
  parts,
  counterText,
  sending,
  canSubmit,
  sendTitle,
  submit,
  sendFiles,
  recording,
  voiceBusy,
  voiceAvailable,
  voiceFormat,
  startVoice,
  stopVoice,
  cancelVoice,
  voiceTitle,
  voiceTime,
  paperUri,
  sendPaper,
  onKeydown,
  messages,
} = useMeshComposer(props, reply)
const replyPreviewName = computed<string>(() => {
  const m = replyingTo.value
  if (!m) return ''
  return m.senderId === 'me' ? t('messenger.you') : m.senderName || t('mesh.chat.unknownSender')
})
const replyPreviewText = computed<string>(() => (replyingTo.value?.text || '').slice(0, 80))

function onReplyTo(message: Message): void {
  replyingTo.value = message
  focusInput()
}

function cancelReply(): void {
  replyingTo.value = null
}

const selection = useMessageSelection()

function goToMesh(): void {
  const net = network.value === 'lxmf' ? 'reticulum' : network.value
  void router.push({ path: '/mesh', query: { net } })
}

async function open(): Promise<void> {
  await meshChat.openDialog(props.dialogId)
  if (ui.isChatOnScreen(props.dialogId)) meshChat.markRead(props.dialogId)
}

onMounted(() => {
  void open()
  focusInput()
})

watch(
  () => props.dialogId,
  () => {
    replyingTo.value = null
    selection.clear()
    // Недописанное голосовое не уходит в чат, который открыли следом.
    cancelVoice()
    void open()
  }
)
</script>
