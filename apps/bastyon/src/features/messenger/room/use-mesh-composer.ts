import { useLxmfRecipient } from './use-lxmf-recipient'
import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { withQuote } from './route-capabilities'
import { computed, watch, onBeforeUnmount, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'

import { appToast } from '@/services/toast/app-toast'
import { parseMeshDialogId } from '@/mesh/ids'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { utf8Length } from '@/mesh/bytes'
import { meshAttachments } from '@/mesh/media'
import { splitForMesh } from '@/mesh/text'
import { useChatInput } from '@/features/messenger/room/use-chat-input'
import { showMicError } from '@/features/messenger/room/use-voice-recording'
import {
  MAX_SECONDS,
  useMeshVoice,
  type MeshVoiceError,
} from '@/features/messenger/room/use-mesh-voice'
import type { MeshAttachment } from '@/db/types'

export function useMeshComposer(props: { dialogId: string }, reply: Ref<string>) {
  const { t, te } = useI18n()

  const meshChat = useMeshChatStore()
  const meshcore = useMeshConnectionStore()
  const meshtastic = useMeshtasticConnectionStore()
  const reticulum = useReticulumStore()
  let disposed = false
  onBeforeUnmount(() => {
    disposed = true
  })
  const active = (id: string) => !disposed && id === props.dialogId

  const network = computed(() => parseMeshDialogId(props.dialogId)?.network ?? 'meshcore')
  const networkName = computed(() => t(`mesh.networks.${network.value}`))
  const connection = computed(() => (network.value === 'meshtastic' ? meshtastic : meshcore))

  const dialog = computed(() => meshChat.dialogs.find((d) => d.id === props.dialogId) ?? null)
  const { recipient, verify, blocked, toggleBlock } = useLxmfRecipient(dialog)
  const messages = computed(() => meshChat.messengerMessages(props.dialogId))

  const isOpenChannel = computed(
    () => dialog.value?.kind === 'channel' && dialog.value.channelKind !== 'private'
  )

  /**
   * Честно о защите: и в Meshtastic, и в MeshCore шифрование кончается на радио.
   * ЛС Meshtastic шифруются ключами узлов (X25519), MeshCore — слабее.
   */
  const securityText = computed<string>(() => {
    const d = dialog.value
    if (d?.unverified) return t('mesh.chat.unverified')
    if (network.value === 'rrc') return t('mesh.rns.nomad.privacy')
    if (network.value === 'lxmf') return t('mesh.chat.lxmfEncryption')
    if (d?.kind === 'room') return t('mesh.chat.room')
    if (!d || d.kind === 'direct') {
      return network.value === 'meshtastic'
        ? t('mesh.chat.pkiEncryption')
        : t('mesh.chat.deviceEncryption')
    }
    return d.channelKind === 'private' ? t('mesh.chat.privateChannel') : t('mesh.chat.openChannel')
  })

  const canSend = computed(() => meshChat.canSend(props.dialogId))

  const radioStateText = computed<string>(() => {
    if (network.value === 'rrc') return t('mesh.rns.nomad.offlineRoom')
    if (network.value === 'lxmf') {
      return reticulum.status === 'running'
        ? t('mesh.chat.otherRadio')
        : t('mesh.errors.rns_not_running')
    }
    const status = connection.value.status
    if (status === 'connecting' || status === 'reconnecting') return t(`mesh.status.${status}`)
    if (status !== 'connected') return t('mesh.chat.noRadio')
    if (network.value === 'meshtastic' && meshtastic.regionUnset) return t('mesh.chat.regionUnset')
    return t('mesh.chat.otherRadio')
  })

  const limit = computed(() => meshChat.textLimit(props.dialogId))

  const {
    inputValue,
    inputRef,
    showEmojiPicker,
    handleInput,
    toggleEmojiPicker,
    onEmojiSelect,
    adjustHeight,
    focusInput,
  } = useChatInput({ onSend: () => {} })

  /** Поле ввода для автовысоты, фокуса и вставки эмодзи. */
  function setInputRef(el: unknown): void {
    if (el instanceof HTMLTextAreaElement) {
      inputRef.value = { $el: el }
      return
    }
    inputRef.value = el as { $el?: HTMLTextAreaElement } | null
  }

  const target = computed(() =>
    reply.value ? messages.value.find((m) => m.id === reply.value) : undefined
  )
  function insertQuote() {
    if (!target.value || target.value.deleted) return
    inputValue.value = withQuote(target.value, inputValue.value)
    reply.value = ''
    focusInput()
  }
  watch(reply, () => {
    if (target.value && !target.value.meshReplyable) insertQuote()
  })
  const usedBytes = computed(() => utf8Length(inputValue.value.trim()))
  const split = computed(() => splitForMesh(inputValue.value, limit.value))
  const tooLong = computed(() => split.value === null)
  const parts = computed(() => split.value?.length ?? 0)

  const counterText = computed<string>(() => {
    if (tooLong.value) return t('mesh.chat.tooLong')
    if (parts.value > 1) return t('mesh.chat.parts', { n: parts.value }, parts.value)
    return t('mesh.chat.bytes', { used: usedBytes.value, limit: limit.value })
  })

  const sending = ref(false)
  preventReloadWhile(() => sending.value || !!inputValue.value)

  const canSubmit = computed(
    () =>
      canSend.value &&
      !!inputValue.value.trim() &&
      !tooLong.value &&
      !sending.value &&
      !encoding.value
  )

  const sendTitle = computed<string>(() =>
    canSend.value ? '' : t(blocked.value ? 'mesh.route.blocked' : 'mesh.chat.noRadio')
  )

  async function submit(): Promise<void> {
    if (!canSubmit.value) return
    const id = props.dialogId
    sending.value = true
    try {
      if (!(await verify()) || !active(id) || !canSend.value) return
      const result = await meshChat.send(props.dialogId, inputValue.value, {
        replyTo: reply.value || undefined,
      })
      if (!active(id)) return
      if (result.ok) {
        inputValue.value = ''
        reply.value = ''
        showEmojiPicker.value = false
        adjustHeight()
      } else {
        appToast.error({ message: t(`mesh.chat.errors.${result.error}`) })
      }
    } catch {
      if (active(id)) appToast.error({ message: t('messenger.notSent') })
    } finally {
      sending.value = false
    }
  }

  /** Картинки и файлы (LXMF); текст из поля уходит подписью к ним. */
  async function sendFiles(files: File[]): Promise<void> {
    if (!canSend.value || sending.value || encoding.value || tooLong.value) return
    const id = props.dialogId
    sending.value = true
    try {
      const attachments = await meshAttachments(files)
      if (!active(id) || !canSend.value) return
      if (!(await verify()) || !active(id) || !canSend.value) return
      const result = await meshChat.sendAttachments(
        id,
        attachments,
        inputValue.value.trim(),
        reply.value || undefined
      )
      if (!active(id)) return
      if (result.ok) {
        reply.value = ''
        inputValue.value = ''
        adjustHeight()
      } else {
        appToast.error({ message: t(`mesh.chat.errors.${result.error}`) })
      }
    } catch {
      if (active(id)) appToast.error({ message: t('messenger.notSent') })
    } finally {
      sending.value = false
    }
  }

  /** Голосовое (LXMF, Ogg Opus или Codec2); текст из поля уходит подписью. */
  async function sendVoice(recorded: MeshAttachment): Promise<void> {
    if (disposed || !canSend.value) return
    const id = props.dialogId
    sending.value = true
    try {
      if (!(await verify()) || !active(id) || !canSend.value) return
      const result = await meshChat.sendAttachments(
        props.dialogId,
        [recorded],
        tooLong.value ? '' : inputValue.value.trim(),
        reply.value || undefined
      )
      if (!active(id)) return
      if (result.ok) {
        reply.value = ''
        if (!tooLong.value) inputValue.value = ''
        adjustHeight()
      } else {
        appToast.error({ message: t(`mesh.chat.errors.${result.error}`) })
      }
    } catch {
      if (active(id)) appToast.error({ message: t('messenger.notSent') })
    } finally {
      sending.value = false
    }
  }

  function voiceError(e: MeshVoiceError): void {
    if (typeof e === 'object') showMicError(e.mic)
    else
      appToast.error({
        message: t(e === 'codec2' ? 'mesh.chat.codecFailed' : 'mesh.chat.voiceUnsupported'),
      })
  }

  const {
    recording,
    format: voiceFormat,
    encoding,
    seconds: voiceSeconds,
    busy: voiceBusy,
    available: voiceAvailable,
    start: startVoice,
    stop: stopVoice,
    cancel: cancelVoice,
  } = useMeshVoice({ onRecorded: (v) => void sendVoice(v), onError: voiceError })

  watch(
    () => props.dialogId,
    () => {
      cancelVoice()
      voiceFormat.value = 'opus'
    },
    { flush: 'sync' }
  )
  preventReloadWhile(() => encoding.value)
  const voiceTitle = computed<string>(() =>
    voiceBusy.value
      ? t('messenger.calls.micBusy')
      : recording.value
        ? t('mesh.chat.voiceSend')
        : t('mesh.chat.voice')
  )

  const voiceTime = computed<string>(() => {
    const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
    return `● ${clock(voiceSeconds.value)} / ${clock(MAX_SECONDS)}`
  })

  /** Бумажное сообщение (LXMF): текст из поля — в QR-код и ссылку `lxm://`. */
  const paperUri = ref<string | null>(null)

  async function sendPaper(): Promise<void> {
    if (!canSend.value || sending.value || encoding.value) return
    if (!inputValue.value.trim()) {
      appToast.error({ message: t('mesh.chat.paperEmpty') })
      return
    }
    const id = props.dialogId
    sending.value = true
    try {
      if (!(await verify()) || !active(id) || !canSend.value) return
      const result = await meshChat.sendPaper(props.dialogId, inputValue.value)
      if (!active(id)) return
      if (result.ok) {
        paperUri.value = result.uri
        reply.value = ''
        inputValue.value = ''
        adjustHeight()
      } else {
        // Ошибки чата и отказы узла («rns_too_large») — из своих разделов.
        const key = [`mesh.chat.errors.${result.error}`, `mesh.errors.${result.error}`].find((k) =>
          te(k)
        )
        appToast.error({
          message: key ? t(key) : t('mesh.errors.generic', { code: result.error }),
        })
      }
    } catch {
      if (active(id)) appToast.error({ message: t('messenger.notSent') })
    } finally {
      sending.value = false
    }
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (!e.repeat) void submit()
    }
  }

  return {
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
    sending: computed(() => sending.value || encoding.value),
    voiceFormat,
    canSubmit,
    sendTitle,
    submit,
    sendFiles,
    recording,
    voiceBusy,
    voiceAvailable,
    startVoice,
    stopVoice,
    cancelVoice,
    voiceTitle,
    voiceTime,
    paperUri,
    sendPaper,
    onKeydown,
    messages,
  }
}
