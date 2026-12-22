import { useTemplateRef, computed, nextTick, onMounted, ref, watch } from 'vue'
import { useMentionPicker } from '@/features/messenger/room/use-mention-picker'
import { useI18n } from 'vue-i18n'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerChatStore } from '@/features/messenger/store/messenger-chat-store'
import { useMessengerProfileCache } from '@/features/messenger/store/messenger-profile-cache'
import { useHistoryNote } from '@/features/messenger/room/use-history-note'
import { useReadReceipts } from '@/features/messenger/room/use-read-receipts'
import { usePartnerInfo } from '@/features/messenger/room/use-partner-info'
import { matrixService } from '@/features/messenger/services/matrix-service'
import { appToast } from '@/services/toast/app-toast'
import { useRoutedDraft } from '@/features/messenger/room/use-routed-draft'
import { isMeshDialogId } from '@/mesh/ids'

export function useRoom(props: { chatId: string; target: string | null }, latest: () => void) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const chat = useMessengerChatStore()
  const cache = useMessengerProfileCache()
  // Родитель создает экземпляр на комнату. Асинхронная отправка не должна
  // затереть черновик другой комнаты после перехода.
  const { chatId, target } = props
  const key = target ? 'new:' + target : chatId
  const input = useTemplateRef<HTMLTextAreaElement>('input')
  const text = computed({
    get: () => chat.drafts[key] || '',
    set: (value: string) => {
      if (value) chat.drafts[key] = value
      else delete chat.drafts[key]
    },
  })
  const mentions = useMentionPicker({
    roomId: computed(() => (store.activeDialog?.group ? chatId : null)),
    text,
    input: () => input.value,
  })
  const creating = ref(false)
  const replying = ref(false)
  const reinviting = ref(false)
  const partner = computed(() =>
    chatId && !store.activeDialog?.group && !isMeshDialogId(chatId)
      ? store.getDirectPartnerAddress(chatId)
      : null
  )
  const changed = computed(() => partner.value && cache.changedKeyPeers[partner.value])
  function acceptKeys() {
    if (partner.value) cache.acceptChangedKeys(partner.value)
  }
  const { seenIds } = useReadReceipts(computed(() => chatId || null))
  const { partnerName, partnerAvatar, reputation, subscribersCount, subscribesCount } =
    usePartnerInfo(store)
  const { lines, errorText, errorDetails } = useHistoryNote({
    get history() {
      return store.activeHistory
    },
    get empty() {
      return !store.activeMessages.length
    },
  })
  const canLoad = computed(() => {
    if (store.hasOlderMesh) return true
    const h = store.activeHistory
    return !!h && !h.error && (!h.reachedStart || !!h.archiveMore) && !isMeshDialogId(chatId)
  })
  const allowed = computed(
    () =>
      !creating.value &&
      !replying.value &&
      !store.activeMeshRoute?.blockedByKey &&
      !store.activeDialog?.peerLeft &&
      (target
        ? store.inviteViewActive && store.lastTargetAddress === target
        : store.activeChatId === chatId &&
          !store.activeDialog?.invite &&
          !store.activeHistory?.invitedBy &&
          store.activeHistory?.error !== 'room_not_found')
  )
  function resize() {
    const el = input.value
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }
  onMounted(resize)
  watch(text, resize, { flush: 'post' })
  const replyId = ref('')
  const routed = useRoutedDraft(
    () => (!target && !isMeshDialogId(chatId) ? chatId : null),
    text,
    replyId,
    () => {
      latest()
      focusInput()
    }
  )
  function keydown(event: KeyboardEvent) {
    if (!event.isComposing && mentions.keydown(event)) return
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229)
      return
    event.preventDefault()
    if (!event.repeat) void send()
  }
  async function send() {
    if (allowed.value && routed.handles) return routed.submit()
    const draft = text.value.trim()
    const body = mentions.encode(draft)
    if (!body || !allowed.value || store.activeMeshRoute?.blocked) return
    if (target) {
      creating.value = true
      try {
        if (await store.sendToNewChat(body)) text.value = ''
      } catch {
        appToast.error({ message: t('messenger.startChatFailed') })
      } finally {
        creating.value = false
      }
      return
    }
    if (replyId.value) {
      replying.value = true
      try {
        if ((await store.replyToMessage(chatId, body, replyId.value)) === false) return
        if (input.value) {
          replyId.value = ''
          text.value = ''
          latest()
        }
      } catch {
        appToast.error({ message: t('messenger.notSent') })
      } finally {
        replying.value = false
        void nextTick(focusInput)
      }
      return
    }
    text.value = ''
    void nextTick(() => {
      input.value?.focus({ preventScroll: true })
      latest()
    })
    try {
      const result = await store.sendMessage(chatId, body)
      if (result === false && input.value && !text.value) text.value = draft
    } catch {
      if (input.value && !text.value) text.value = draft
      appToast.error({ message: t('messenger.notSent') })
    }
  }
  async function reinvite() {
    const dialog = store.activeDialog
    if (reinviting.value || !dialog?.peerLeft || dialog.id !== chatId) return
    reinviting.value = true
    try {
      if (!(await matrixService.reinviteDirectPeer(chatId, dialog.partner.id)))
        appToast.error({ message: t('messenger.chatNotReady') })
      if (input.value) await store.loadDialogs(true)
    } catch {
      appToast.error({ message: t('messenger.reinviteFailed') })
    } finally {
      reinviting.value = false
    }
  }
  function focusInput() {
    input.value?.focus({ preventScroll: true })
  }
  return {
    store,
    replyId,
    routed,
    mentions,
    partner,
    focusInput,
    replying,
    chat,
    partnerName,
    partnerAvatar,
    reputation,
    subscribersCount,
    subscribesCount,
    seenIds,
    text,
    creating,
    reinviting,
    allowed,
    changed,
    acceptKeys,
    lines,
    errorText,
    errorDetails,
    canLoad,
    keydown,
    send,
    reinvite,
  }
}
