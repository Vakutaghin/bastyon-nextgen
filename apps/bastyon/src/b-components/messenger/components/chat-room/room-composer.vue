<template>
  <RouteDraft v-if="!pending && !selecting" :draft="draft" />
  <SC_ChatInputBar v-if="!pending" v-show="!selecting" ref="inputAreaRef">
    <!-- RECORDING STATE: с первого касания, не дожидаясь микрофона. -->
    <template v-if="isRecording">
      <SC_RecordingTimer data-testid="voice-timer" :class="{ live: isCapturing }">{{
        recordingDuration
      }}</SC_RecordingTimer>

      <template v-if="isLocked">
        <SC_CancelButton @click="cancelRecording">{{ t('messenger.cancel') }}</SC_CancelButton>

        <SC_SendButton :aria-label="t('messenger.sendVoiceMessage')" @click="stopRecording">
          <SendOutlined />
        </SC_SendButton>
      </template>

      <!-- Подсказки едут за пальцем: --voice-* на панели ставит use-voice-recording. -->
      <template v-else>
        <SC_SwipeHint>
          <LeftOutlined />
          <span>{{ t('messenger.slideToCancel') }}</span>
        </SC_SwipeHint>
        <SC_LockHint data-testid="voice-lock-hint" :title="t('messenger.slideToLock')">
          <LockOutlined />
          <UpOutlined />
        </SC_LockHint>
      </template>
    </template>

    <!-- NORMAL STATE -->
    <template v-else>
      <EmojiPicker v-if="showEmojiPicker" @select="onEmojiSelect" />
      <MentionPicker
        v-if="mentionOpen"
        :members="mentionShown"
        :active="mentionActive"
        :list-id="MENTION_LIST_ID"
        @pick="pickMention"
      />

      <!-- До первого сообщения комнаты нет: файлы, PKOIN и голосовые — после него. -->
      <SC_InputSlot
        v-if="
          !inviteMode &&
          draft.options.media &&
          !draft.pending &&
          !draft.busy &&
          !draft.voice.recording
        "
      >
        <VideoReview ref="videoReview" />
        <AttachmentPanel
          :can-video="draft.options.matrix"
          :can-send-pkoin="canSendPkoin && draft.options.pkoin"
          :can-send-ipfs="canSendIpfs && draft.options.matrix"
          :can-share-mesh="!isGroupChat && canShareMesh && draft.options.matrix"
          @picking="draft.picking"
          @pick-files="(files, options) => handlePickFiles(files, options, true)"
          @pick-pkoin="openPkoinModal"
          @pick-ipfs="sendViaIpfs"
          @pick-mesh="shareMeshAddress"
        />
      </SC_InputSlot>

      <!-- Смайлик и голосовой ввод — внутри поля: справа от него остаётся одна
             кнопка, и на телефоне тексту достаётся почти вся ширина. -->
      <SC_InputField>
        <SC_FieldInput
          ref="inputRef"
          v-model="inputValue"
          :placeholder="t('messenger.inputPlaceholder')"
          :aria-label="t('messenger.inputPlaceholder')"
          rows="1"
          enterkeyhint="send"
          aria-autocomplete="list"
          :aria-expanded="mentionOpen ? 'true' : undefined"
          :aria-controls="mentionOpen ? MENTION_LIST_ID : undefined"
          :aria-activedescendant="mentionOpen ? `${MENTION_LIST_ID}-${mentionActive}` : undefined"
          @keydown="onInputKeydown"
          @keyup="onInputKeyup"
          @input="onInput"
          @click="updateMention"
          @blur="closeMention"
        />

        <SC_FieldTools>
          <SC_EmojiToggleButton
            type="button"
            :aria-label="t('messenger.openEmojiPicker')"
            :aria-expanded="showEmojiPicker"
            @click="toggleEmojiPicker"
          >
            <SmileOutlined />
          </SC_EmojiToggleButton>

          <!-- Голосовой ввод текстом (не голосовое сообщение — оно у микрофона справа).
                 В узком окне, пока в поле есть текст, кнопка прячется — место тексту;
                 диктовка идёт — видна, чтобы её остановить. -->
          <SC_InputSlot v-show="showDictation" data-testid="dictation-slot">
            <VoiceInputButton
              ref="dictationRef"
              :get-element="getInputEl"
              :language="String(locale)"
            />
          </SC_InputSlot>
        </SC_FieldTools>
      </SC_InputField>
    </template>

    <!-- VOICE BUTTON (видна при записи или когда input пуст). Жест — pointer
           events; mousedown и touchstart гасим, чтобы поле не теряло фокус и
           клавиатура телефона не пряталась. С клавиатуры — запись с замком. -->
    <SC_VoiceButton
      v-if="draft.options.net === 'lxmf' && !draft.pending && !draft.busy && !draft.voice.recording"
      type="button"
      :aria-label="t('mesh.chat.voice')"
      :title="t(draft.voice.available ? 'mesh.chat.voice' : 'mesh.chat.voiceUnsupported')"
      :disabled="draft.voice.busy || !draft.voice.available"
      @click="draft.record"
      ><MicIcon
    /></SC_VoiceButton>
    <SC_VoiceButton
      v-if="!draft.handles && !inviteMode && !inputValue.trim() && !isLocked"
      :disabled="!!audioCalls.call || micActivity.dictation || micActivity.mesh"
      :class="{ recording: isRecording }"
      :aria-label="
        isRecording ? t('messenger.recordingInProgress') : t('messenger.recordVoiceMessage')
      "
      @pointerenter="warmUpMic"
      @pointerdown="onPressStart"
      @mousedown.prevent
      @touchstart.prevent
      @contextmenu.prevent
      @keydown.enter.prevent="startLocked"
      @keydown.space.prevent="startLocked"
    >
      <MicIcon />
    </SC_VoiceButton>

    <SC_HoldHint v-if="holdHint && !isRecording" role="status">
      {{ t('messenger.holdToRecord') }}
    </SC_HoldHint>

    <!-- TEXT SEND BUTTON (виден когда есть текст и не идёт запись). -->
    <SC_SendButton
      v-if="(draft.pending || inputValue.trim()) && !isRecording && !isLocked"
      :disabled="creatingChat || draft.disabled"
      :aria-label="t('messenger.sendMessage')"
      :title="t('messenger.sendHint')"
      @click="submit"
    >
      <SendOutlined />
    </SC_SendButton>
  </SC_ChatInputBar>
</template>
<script setup lang="ts">
import RouteDraft from './route-draft.vue'
import { useRoutedDraft } from '@/features/messenger/room/use-routed-draft'
import { useMicrophoneActivityStore } from '@/stores/microphone-activity-store'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  LeftOutlined,
  LockOutlined,
  MicIcon,
  SendOutlined,
  SmileOutlined,
  UpOutlined,
} from '@/components/icons'
import type { Message } from '@/features/messenger/types'
import { matrixService } from '@/features/messenger/services/matrix-service'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { useMessengerChatStore } from '@/features/messenger/store/messenger-chat-store'
import EmojiPicker from '../emoji-picker/emoji-picker.vue'
import VoiceInputButton from '@/b-components/voice-input/voice-input-button.vue'
import { useNarrowInput } from './use-narrow-input'
import VideoReview from '@/ui/chat-video/review.vue'
import AttachmentPanel from '../attachment-panel/attachment-panel.vue'
import MentionPicker from './mention-picker.vue'
import { useMentionPicker } from '@/features/messenger/room/use-mention-picker'
import { useMessengerStore } from '@/features/messenger/store'
import { usePasteDrop } from '@/features/messenger/room/use-paste-drop'
import { useVoiceRecording, warmUpMic } from '@/features/messenger/room/use-voice-recording'
import { useChatInput } from '@/features/messenger/room/use-chat-input'
import { useIpfsSend } from './use-ipfs-send'
import { useMeshShare } from '@/features/messenger/room/use-mesh-share'
import { sendAttachments } from '@/features/messenger/room/send-attachments'
import { useComposerPicker } from './use-composer-picker'
import { useMessengerPrivacyStore } from '@/features/messenger/store/messenger-privacy-store'
import {
  SC_ChatInputBar,
  SC_RecordingTimer,
  SC_CancelButton,
  SC_SendButton,
  SC_SwipeHint,
  SC_LockHint,
  SC_InputSlot,
  SC_InputField,
  SC_FieldInput,
  SC_FieldTools,
  SC_EmojiToggleButton,
  SC_VoiceButton,
  SC_HoldHint,
} from './styled'

import { toRef } from 'vue'
import { useRecordingBroadcast } from '@/features/messenger/room/use-recording-signal'
const props = defineProps<{
  inviteMode: boolean
  focusOnOpen: boolean
  pending: boolean
  selecting: boolean
  container: unknown
  canSendPkoin: boolean
}>()
const replyingTo = defineModel<Message | null>('reply', { required: true })
const emit = defineEmits<{ send: [text: string]; pkoin: [] }>()
function openPkoinModal() {
  emit('pkoin')
}
const store = useMessengerStore()
const chatStore = useMessengerChatStore()
const uiStore = useMessengerUiStore()
const { t, locale } = useI18n()
const activeRoomId = computed<string | null>(() => uiStore.activeChatId)
const isGroupChat = computed<boolean>(() => !!store.activeDialog?.group)
const audioCalls = useAudioCallStore()
const micActivity = useMicrophoneActivityStore()
const privacy = useMessengerPrivacyStore()
// Отправка собственного typing-статуса (throttle: не чаще раза в 3с).
// «Показывать, что я печатаю» выключено в настройках — не шлём вовсе.
let lastTypingSent = 0
function notifyTyping(): void {
  const rid = activeRoomId.value
  if (!rid || !draft.options.matrix || !privacy.prefs.typing) return
  const now = Date.now()
  if (now - lastTypingSent > 3000) {
    lastTypingSent = now
    void matrixService.sendTyping(rid, true)
  }
}
function stopTyping(): void {
  const rid = activeRoomId.value
  if (!rid || !lastTypingSent) return
  lastTypingSent = 0
  void matrixService.sendTyping(rid, false)
}

// Поле ввода + emoji-пикер.
const {
  inputValue,
  inputRef,
  showEmojiPicker,
  handleSend,
  handleKeydown,
  handleInput,
  toggleEmojiPicker,
  onEmojiSelect,
  focusInput,
  adjustHeight,
} = useChatInput({
  onSend: (typed) => {
    // «@имя» участников группы — упоминания в формате прежнего Bastyon.
    const text = encodeMentionText(typed)
    stopTyping()
    // Сообщение ушло — голосовой ввод выключается без хвоста: дораспознанная
    // фраза и новые слова не начнут следующее сообщение сами.
    dictationRef.value?.cancel()
    if (props.inviteMode) {
      void sendFirstMessage(text)
      return
    }
    // Активен ответ — шлём как reply (m.in_reply_to) напрямую через стор и
    // сбрасываем баннер; обычная отправка идёт через @send родителю.
    if (replyingTo.value && store.activeChatId) {
      const replyId = replyingTo.value.id
      replyingTo.value = null
      void store.replyToMessage(store.activeChatId, text, replyId)
      return
    }
    emit('send', text)
  },
})

const replyId = computed({
  get: () => replyingTo.value?.id ?? '',
  set: (id: string) => {
    if (!id) replyingTo.value = null
  },
})
const draft = useRoutedDraft(
  () => (props.inviteMode ? null : activeRoomId.value),
  inputValue,
  replyId,
  focusInput
)
function submit() {
  if (!draft.handles) return handleSend()
  dictationRef.value?.cancel()
  void draft.submit()
}

/** Поле ввода сообщения — для голосового ввода. */
function getInputEl(): HTMLTextAreaElement | null {
  return inputRef.value?.$el ?? null
}

// Упоминания в группе: «@» — список участников над полем (use-mention-picker).
const MENTION_LIST_ID = 'chat-mention-list'
const mentionRoom = computed<string | null>(() =>
  isGroupChat.value && !props.inviteMode ? activeRoomId.value : null
)
const {
  open: mentionOpen,
  shown: mentionShown,
  active: mentionActive,
  update: updateMention,
  close: closeMention,
  pick: pickMention,
  keydown: mentionKeydown,
  encode: encodeMentionText,
} = useMentionPicker({
  roomId: mentionRoom,
  text: inputValue,
  input: getInputEl,
  onChange: adjustHeight,
})
/** Список участников открыт — стрелки, Enter и Esc его. */
function onInputKeydown(e: KeyboardEvent): void {
  if (mentionKeydown(e)) return
  if (draft.handles && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (!e.repeat && !e.isComposing && e.keyCode !== 229) submit()
    return
  }
  handleKeydown(e)
}
function onInput(): void {
  handleInput()
  updateMention()
}
/** Каретку сдвинули стрелками — может, она теперь в «@имени» или вышла из него. */
function onInputKeyup(e: KeyboardEvent): void {
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) updateMention()
}
const dictationRef = ref<InstanceType<typeof VoiceInputButton> | null>(null)

// Недописанное сообщение ждёт в своём чате: ушли к списку или в другой чат —
// текст на месте, когда вернулись. Только в памяти, до выхода из аккаунта:
// переписка шифруется, и черновик на диск не пишем.
const draftKey = (): string | null => (props.inviteMode ? null : activeRoomId.value)
const restoredDraft = draftKey() ? chatStore.drafts[draftKey()!] : undefined
if (restoredDraft) inputValue.value = restoredDraft
watch(inputValue, (value) => {
  const key = draftKey()
  if (!key) return
  if (value) chatStore.drafts[key] = value
  else delete chatStore.drafts[key]
})

onMounted(() => {
  // В окне чата на компьютере можно сразу печатать.
  if (props.focusOnOpen && uiStore.isOpen) focusInput()
  // Многострочный черновик — поле сразу нужной высоты.
  else if (restoredDraft) void nextTick(adjustHeight)
})

// Шлём typing-нотификацию, пока пользователь печатает в активной комнате.
watch(inputValue, (value) => {
  if (value) notifyTyping()
})

// Выключили «печатает», пока набирали, — собеседнику сразу «перестал».
watch(
  () => privacy.prefs.typing,
  (on) => {
    if (!on && lastTypingSent) stopTyping()
  }
)

// Голосовая запись с touch-жестами.
const {
  isRecording,
  isCapturing,
  isLocked,
  recordingDuration,
  holdHint,
  onPressStart,
  startLocked,
  cancelRecording,
  stopRecording,
} = useVoiceRecording({
  currentChatId: () => store.activeChatId,
  onAudioRecorded: async (blob, duration, chatId) => {
    // Отправляем ИМЕННО в тот чат, где записывали (V28).
    if (chatId && draft.options.matrix) {
      await store.sendAudio(chatId, blob, { duration, name: 'voice-message' })
    }
  },
})

// Пока записываете — собеседникам «записывает голосовое…», если не выключено в настройках.
// С ответа микрофона, а не с касания: короткое нажатие — не запись.
watch(
  isRecording,
  (value) => {
    micActivity.message = value
  },
  { flush: 'sync' }
)
onBeforeUnmount(() => {
  micActivity.message = false
})
watch(
  () => draft.options.matrix,
  (matrix) => {
    if (!matrix) {
      cancelRecording()
      stopTyping()
    }
  }
)
useRecordingBroadcast(activeRoomId, isCapturing, () => privacy.prefs.recording)

/** Первое сообщение новому собеседнику: создаётся комната, потом уходит текст. */
const creatingChat = ref(false)

async function sendFirstMessage(text: string): Promise<void> {
  if (creatingChat.value) return
  creatingChat.value = true
  try {
    // Не вышло (нет ключей у собеседника, нет связи) — текст возвращается в поле.
    if (!(await store.sendToNewChat(text))) inputValue.value = text
  } catch (e) {
    console.error('[ChatRoom] Failed to start chat room:', e)
    inputValue.value = text
  } finally {
    creatingChat.value = false
  }
}

// === Файлы: drag/drop, paste, кнопка-«скрепка». ===
const inputAreaRef = ref<HTMLElement | null>(null)

// Узкая панель (телефон, маленькое окно): пока в поле текст, голосовой ввод
// уступает место тексту. Диктовка идёт — кнопка видна, её надо остановить.
const narrowInput = useNarrowInput(inputAreaRef)
const showDictation = computed<boolean>(
  () => !narrowInput.value || !inputValue.value.trim() || !!dictationRef.value?.active
)

// Файл через IPFS — ссылкой в чат, как обычное сообщение.
let fileRoom: string | null = null
onBeforeUnmount(() => {
  fileRoom = null
})
const {
  available: canSendIpfs,
  sendViaIpfs: publishIpfs,
  sending: publishing,
} = useIpfsSend(
  (text) => emit('send', text),
  () => !!fileRoom && fileRoom === activeRoomId.value && !props.pending
)
function sendViaIpfs() {
  if (publishing.value || !draft.options.matrix) return
  fileRoom = activeRoomId.value
  void publishIpfs()
}
const { available: canShareMesh, shareAddress: shareMeshAddress } = useMeshShare(() =>
  activeRoomId.value ? store.shareMeshBinding(activeRoomId.value) : Promise.resolve('failed')
)
const videoReview = ref<InstanceType<typeof VideoReview> | null>(null)
async function handlePickFiles(files: File[], options?: { asFile: boolean }, picker = false) {
  const chatId = store.activeChatId
  if (!chatId || props.pending || (await draft.stage(files, options?.asFile, picker))) return
  if (!options?.asFile && files.some((f) => f.type.startsWith('video/'))) {
    files = (await videoReview.value?.review(files)) ?? []
    if (!files.length || props.pending) return
  }
  if (draft.options.matrix && store.activeChatId === chatId)
    await sendAttachments(chatId, files, canSendIpfs, options)
}
const { isDragging, bindDropToRef, bindPasteToRef } = usePasteDrop({
  onMediaFiles: handlePickFiles,
  onOtherFiles: handlePickFiles,
})
bindDropToRef(toRef(props, 'container'))
bindPasteToRef(inputAreaRef)

useComposerPicker(inputAreaRef, showEmojiPicker, focusInput)
defineExpose({ focusInput, isDragging })
</script>
