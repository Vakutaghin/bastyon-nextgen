import { ref, computed, useTemplateRef, watch, onBeforeUnmount, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { useMicrophoneActivityStore } from '@/stores/microphone-activity-store'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerPrivacyStore } from '@/features/messenger/store/messenger-privacy-store'
import { useVoiceRecording } from '@/features/messenger/room/use-voice-recording'
import {
  useRecordingBroadcast,
  useRecordingIndicator,
} from '@/features/messenger/room/use-recording-signal'
import { useIpfsSend } from '@/features/messenger/room/use-ipfs-send'
import { usePasteDrop } from '@/features/messenger/room/use-paste-drop'
import { sendAttachments } from '@/features/messenger/room/send-attachments'
import { useMeshShare } from '@/features/messenger/room/use-mesh-share'
import { useIpfsWindows } from '../media/use-open-ipfs'

export function useRoomMedia(
  room: string,
  allowed: Ref<boolean>,
  partner: Ref<string | null>,
  latest: () => void
) {
  const store = useMessengerStore()
  const { t } = useI18n()
  const auth = useAuthStore()
  const epoch = auth.accountEpoch
  const calls = useAudioCallStore()
  const mic = useMicrophoneActivityStore()
  const privacy = useMessengerPrivacyStore()
  const chatId = computed(() => room || null)
  const { recordingName } = useRecordingIndicator(chatId)
  const blocked = computed(() => !!calls.call || mic.dictation || mic.mesh || !allowed.value)
  const voice = useVoiceRecording({
    currentChatId: () => room,
    onAudioRecorded: async (blob, duration, id) => {
      if (id && auth.accountEpoch === epoch) {
        await store.sendAudio(id, blob, { duration, name: 'voice-message' })
        if (store.activeChatId === room) latest()
      }
    },
  })
  watch(
    voice.isRecording,
    (value) => {
      mic.message = value
    },
    { flush: 'sync' }
  )
  watch(blocked, (value) => {
    if (value) voice.cancelRecording()
  })
  useRecordingBroadcast(chatId, voice.isCapturing, () => privacy.prefs.recording)
  onBeforeUnmount(() => {
    mic.message = false
  })

  const { ui } = useIpfsWindows()
  let disposed = false
  onBeforeUnmount(() => {
    disposed = true
  })
  const active = () =>
    !disposed &&
    !!room &&
    allowed.value &&
    store.activeChatId === room &&
    auth.accountEpoch === epoch
  const ipfs = useIpfsSend(
    (text) => {
      void store.sendMessage(room, text)
      latest()
    },
    (options) => ui.error(options),
    active
  )
  const picker = useTemplateRef<HTMLInputElement>('picker')
  const container = useTemplateRef<HTMLElement>('roomEl')
  const composer = useTemplateRef<HTMLFormElement>('composer')
  const transfer = ref(false)
  const asFile = ref(false)
  const mesh = useMeshShare(() => store.shareMeshBinding(room))
  const attachments = computed(() => [
    { id: 'photo', label: t('messenger.photo') },
    { id: 'file', label: t('messenger.file') },
    ...(partner.value && mesh.available ? [{ id: 'mesh', label: t('mesh.share.menu') }] : []),
    ...(ipfs.available
      ? [{ id: 'ipfs', label: t('messenger.ipfsFile'), disabled: ipfs.sending.value }]
      : []),
    ...(partner.value ? [{ id: 'pkoin', label: t('messenger.sendPkoin') }] : []),
  ])
  function attach(id: string) {
    if (!active()) return
    if (id === 'mesh' && partner.value) {
      void mesh.shareAddress()
      return
    }
    if (id === 'pkoin') {
      transfer.value = true
      return
    }
    if (id === 'ipfs') {
      void ipfs.sendViaIpfs()
      return
    }
    const el = picker.value
    if (!el) return
    asFile.value = id === 'file'
    el.accept = asFile.value ? '' : 'image/*'
    el.click()
  }
  function files(list: File[], original = false) {
    if (!active() || voice.isRecording.value || !list.length) return
    void sendAttachments(room, list, ipfs.available, { asFile: original })
    latest()
  }
  function picked() {
    const el = picker.value
    if (!el) return
    files(Array.from(el.files ?? []), asFile.value)
    el.value = ''
  }
  const { isDragging, bindDropToRef, bindPasteToRef } = usePasteDrop({
    onMediaFiles: files,
    onOtherFiles: files,
  })
  bindDropToRef(container)
  bindPasteToRef(composer)
  return { ...voice, recordingName, blocked, attachments, attach, picked, isDragging, transfer }
}
