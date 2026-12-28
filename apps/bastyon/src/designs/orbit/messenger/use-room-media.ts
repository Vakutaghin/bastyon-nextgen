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
import type { RoutedDraft } from '@/features/messenger/room/use-routed-draft'
import { useMeshShare } from '@/features/messenger/room/use-mesh-share'
import { useIpfsWindows } from '../media/use-open-ipfs'

export function useRoomMedia(
  room: string,
  allowed: Ref<boolean>,
  partner: Ref<string | null>,
  latest: () => void,
  routed: RoutedDraft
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
      if (id && routed.options.matrix && auth.accountEpoch === epoch) {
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
  watch(
    () => routed.options.matrix,
    (v) => {
      if (!v) {
        transfer.value = false
        voice.cancelRecording()
      }
    }
  )
  const asFile = ref(false)
  const mesh = useMeshShare(() => store.shareMeshBinding(room))
  const attachments = computed(() => [
    { id: 'photo', label: t(routed.options.matrix ? 'messenger.media' : 'messenger.photo') },
    { id: 'file', label: t('messenger.file') },
    ...(routed.options.matrix && partner.value && mesh.available.value
      ? [{ id: 'mesh', label: t('mesh.share.menu') }]
      : []),
    ...(routed.options.matrix && ipfs.available
      ? [{ id: 'ipfs', label: t('messenger.ipfsFile'), disabled: ipfs.sending.value }]
      : []),
    ...(routed.options.pkoin && partner.value
      ? [{ id: 'pkoin', label: t('messenger.sendPkoin') }]
      : []),
  ])
  function attach(id: string) {
    if (!active() || (!routed.options.matrix && !['photo', 'file'].includes(id))) return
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
    el.accept = asFile.value ? '' : routed.options.matrix ? 'image/*,video/*' : 'image/*'
    routed.picking()
    el.click()
  }
  const videoReview = useTemplateRef<{ review: (files: File[]) => Promise<File[]> }>('videoReview')
  async function files(list: File[], original = false, picker = false) {
    if (!active() || voice.isRecording.value || !list.length) return
    if ((await routed.stage(list, original, picker)) || !active() || !routed.options.matrix) return
    if (!original && list.some((f) => f.type.startsWith('video/'))) {
      list = (await videoReview.value?.review(list)) ?? []
      if (!list.length || !active() || !routed.options.matrix) return
    }
    void sendAttachments(room, list, ipfs.available, { asFile: original })
    latest()
  }
  function picked() {
    const el = picker.value
    if (!el) return
    files(Array.from(el.files ?? []), asFile.value, true)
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
