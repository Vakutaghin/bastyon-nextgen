import { computed } from 'vue'
import { formatClock, formatDateTimeNumeric } from '@/helpers/common/date-formatter'
import { parseIpfsFileLink, parseIpfsNameLink } from '@/helpers/ipfs/ipfs-link'
import { supportReportPreview } from '@/features/messenger/lib/support-report-preview'
import { plainMentions } from '@/features/messenger/lib/mentions'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { isMeshDialogId } from '@/mesh/ids'
import {
  isGroupDialog,
  isMeshTransport,
  type Dialog,
  type Message,
} from '@/features/messenger/types'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { useMessengerChatStore } from '@/features/messenger/store/messenger-chat-store'
import { useMessengerArchiveStore } from '@/features/messenger/store/messenger-archive-store'
import { useMessengerScreenStore } from '@/features/messenger/store/messenger-screen-store'
import { archivableChatId } from '@/features/messenger/lib/archive-prefs'
import {
  seenMessageIds,
  type ReceiptRoom,
} from '@/features/messenger/store/messenger-chat-store/read-receipts'
import { matrixService } from '@/features/messenger/services/matrix-service'
import { chatUserName } from '@/features/messenger/helpers'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from '@/features/messenger/store/consts'
import { useDialogNotifications } from '../room/use-dialog-notifications'
import { lastMessageMark } from './last-message-mark'
export function useChatRow(props: { dialog: Dialog }) {
  const { t } = useI18n()
  const store = useMessengerStore()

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
  function archiveConfirm() {
    const id = props.dialog.id
    const on = !archived.value
    const name = props.dialog.partner.name
    const count = archive.stats[props.dialog.id]?.count ?? 0
    return {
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

      onOk: () => archive.setChat(id, on),
    }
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

  const rowTime = computed(() => {
    const { invite, createdAt } = props.dialog
    if (invite && createdAt) return formatDateTimeNumeric(createdAt)
    const time = lastMessage.value?.timestamp
    return time ? formatClock(time) : ''
  })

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

  const lastFailed = computed(() => {
    const m = lastMessage.value
    if (!m || !isMine(m) || m.status !== 'failed') return null
    return t(m.deliveryUnknown ? 'mesh.chat.deliveryUnknown' : 'messenger.notSent')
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

  const ui = useMessengerUiStore()
  function prepareMentionJump(): void {
    const { id: chatId, unreadMentionId: id } = props.dialog
    if (id) ui.mentionJump = { chatId, id }
  }

  return {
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
    rowTime,
    isMine,
    lastMark,
    lastFailed,
    canPin,
    pinned,
    onTogglePinned,
    ...useDialogNotifications(() => props.dialog),
    prepareMentionJump,
  }
}
