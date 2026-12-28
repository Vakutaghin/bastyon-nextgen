import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { useShareToChatStore } from '@/stores/share-to-chat-store'
import type { Dialog } from '@/features/messenger/types'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerScreenStore } from '@/features/messenger/store/messenger-screen-store'
import { isOpenChat, shareMessageText, shareTargets } from '@/features/messenger/lib/share-to-chat'
/** За раз — не больше: каждое сообщение уходит отдельно, а у сервера чатов есть предел частоты. */
export const MAX_CHATS = 10

interface ChatPickerOptions {
  tooLargeForChat?: (file: File, canSendIpfs: boolean, asFile: boolean) => boolean
  canOpenChat?: boolean
}

export function useChatPicker({ tooLargeForChat, canOpenChat }: ChatPickerOptions = {}) {
  const { t } = useI18n()
  const shareStore = useShareToChatStore()
  const messenger = useMessengerStore()
  const screen = useMessengerScreenStore()
  watch(
    () => messenger.currentUser?.id,
    () => {
      if (shareStore.isOpen) shareStore.close()
    }
  )

  const query = ref('')
  const comment = ref('')
  const selected = shallowRef<Set<string>>(new Set())

  /** Все чаты, куда можно отправить, по порядку; поиск только сужает показ. */
  const allTargets = computed(() => shareTargets(messenger.dialogs, '', screen.hiddenIds))
  const targets = computed(() =>
    query.value.trim() ? shareTargets(allTargets.value, query.value) : allTargets.value
  )
  const full = computed<boolean>(() => selected.value.size >= MAX_CHATS)

  /** Ссылка с ключом файла не уходит в чат без шифрования: ключ увидел бы сервер. */
  function blocked(dialog: Dialog): boolean {
    return !!shareStore.target?.secret && isOpenChat(dialog)
  }

  const emptyText = computed<string>(() => {
    if (query.value.trim()) return t('shareToChat.notFound')
    if (messenger.isChatsLoading) return t('shareToChat.loading')
    if (messenger.syncError) return t('shareToChat.offline')
    return t('shareToChat.noChats')
  })

  // Каждое открытие — с чистого листа.
  watch(
    () => shareStore.isOpen,
    (open) => {
      if (!open) return
      query.value = ''
      comment.value = ''
      selected.value = new Set()
    }
  )

  function toggle(id: string): void {
    const next = new Set(selected.value)
    if (next.has(id)) next.delete(id)
    else if (next.size < MAX_CHATS) next.add(id)
    selected.value = next
  }

  function send(): void {
    const target = shareStore.target
    if (!target || !shareStore.isOpen) return
    if (
      target.files?.some(
        ({ kind, file }) => !tooLargeForChat || tooLargeForChat(file, false, kind !== 'image')
      )
    )
      return
    const text = shareMessageText(target.link, comment.value)
    // В порядке списка — так, как их видно; поиск выбранное не отменяет.
    const chats = allTargets.value.filter((d) => selected.value.has(d.id) && !blocked(d))
    if (!chats.length) return
    // Окно закрывается сразу, как в Telegram: сообщение встаёт в чат, как
    // набранное в нём, и уходит, когда ответит сервер чатов (без связи — ждёт).
    // По одному: у сервера предел частоты. Не ушедшее — в чате с «Повторить».
    const owner = messenger.currentUser?.id
    shareStore.close()
    void (async () => {
      for (const d of chats) {
        if (messenger.currentUser?.id !== owner) return
        if (text.trim()) await messenger.sendMessage(d.id, text)
        for (const { kind, file, duration } of target.files || []) {
          if (messenger.currentUser?.id !== owner) return
          if (kind === 'audio') await messenger.sendAudio(d.id, file, { duration, name: file.name })
          else if (kind === 'image') await messenger.sendImage(d.id, file, { name: file.name })
          else if (kind === 'video') await messenger.sendVideo(d.id, file, { name: file.name })
          else await messenger.sendFile(d.id, file, { name: file.name })
        }
      }
    })().catch(() => appToast.error({ message: t('postCard.shareFailed') }))
    if (chats.length === 1) {
      const id = chats[0]!.id
      const key = `share-to-chat-${id}`
      appToast.success({
        message: t('shareToChat.sentTo', { name: chats[0]!.partner.name ?? '' }),
        ...(canOpenChat
          ? {
              key,
              description: t('shareToChat.open'),
              onClick: () => {
                appToast.close(key)
                if (owner !== messenger.currentUser?.id) return
                // openChat selects a room but does not show the messenger. Select it
                // immediately so a pending login cannot override a later navigation.
                if (!messenger.isOpen && !messenger.isFullScreen) void messenger.openMessenger()
                void messenger.openChat(id)
              },
            }
          : {}),
      })
    } else {
      appToast.success({ message: t('shareToChat.sentMany', { n: chats.length }, chats.length) })
    }
  }
  return { shareStore, query, comment, selected, targets, full, blocked, emptyText, toggle, send }
}
