// Подписки главного стора на события Matrix-клиента: Room.timeline (реакции,
// удаления, новые сообщения → звук/уведомление/read-marker/перезагрузка
// диалогов) и sync (состояние синка, первая загрузка диалогов на PREPARED).
// Вынесено из messenger-store: обработчики зависят только от подсторов и
// двух колбэков, поэтому проверяются на фейковом matrixService без pinia.

import { t } from '@/i18n'
import { notifyMessage } from '@/composables/use-browser-notifications'
import { logger } from '@/services/logger'
import { playSound } from '@/services/app-sounds'

import { matrixService } from '../../services/matrix-service'
import {
  editTargetOf,
  getEventContent,
  getEventId,
  getEventType,
  getEventRoomId,
  getEventSender,
  getEventTs,
  isRenderableMessageEvent,
  getAddressFromMatrixId,
} from '../../helpers'
import { hasMentionsTag } from '../../lib/group-notifications'
import { findMentions } from '../../lib/mentions'
import { notificationPreviewFor, senderDisplayName } from './notification-preview'
import { matrixFailure } from '@nextgen/messenger/sync-error'
import { matrixDiagnostic, matrixFailureMessage } from '../../lib/matrix-diagnostics'
import { msSinceForeground } from '@/helpers/common/app-foreground'
import { markDeleted } from '../../lib/chat-history'
import { archiveRedactIds } from '../../lib/archive-redact'
import { SOUND_MAX_AGE } from '../consts'
import type { MessengerStoreContext } from './types'
import { isOfflineNow } from '@nextgen/pocketnet/network'

const log = logger.scope('[MessengerStore]')

/** Комната из `Room.myMembership`: своё событие членства — кто и когда пригласил. */
interface InvitedRoom {
  roomId?: string
  getMember?: (id: string) => {
    name?: string
    events?: { member?: { getSender?: () => string; getTs?: () => number } | null }
  } | null
}

/** Сколько после возврата в приложение переподключаемся без паузы SDK (мс). */
const FOREGROUND_RETRY_WINDOW_MS = 10_000

export interface MatrixListenerCallbacks {
  current?: () => boolean
  onSynced?: () => void
  checkMeshPermissions?: () => void
  waitingForMesh?: (id: string) => boolean
  replyToBinding?: (msg: import('../../types').Message) => Promise<void>
  /** Полная (silent) перезагрузка диалогов — на 'PREPARED'. */
  loadDialogs: (silent?: boolean) => Promise<void>
  /** Дебаунсированная перезагрузка — на каждое новое сообщение. */
  scheduleLoadDialogs: () => void
  /** Отметить чат прочитанным, если он на экране (read-marker). */
  markRoomRead: (roomId: string) => Promise<void>
  /** Счётчики непрочитанных — по свежим числам сервера, после каждого синка. */
  refreshUnreadCounts?: () => void
  /** Связь есть — повторить недошедшие отметки «прочитано» (use-read-markers). */
  flushReadMarkers?: () => void
  /**
   * Сервер отверг токен (M_UNKNOWN_TOKEN): SDK остановил синк и сам больше не
   * пробует — нужен новый вход.
   */
  onTokenRejected?: () => void
  /** Копия переписки на устройстве (use-archive-sync, messenger-archive-store). */
  archive?: ArchiveListenerHooks
  /** Фильтр входящих прячет этот чат: без звука и уведомления (messenger-screen-store). */
  silences?: (roomId: string, senderId: string) => Promise<boolean>
}

export interface ArchiveListenerHooks {
  /** В комнате новое: сохранить; `changed` — у этого сообщения сменились реакции или текст. */
  noteRoom: (roomId: string, changed?: string) => void
  /** Сообщения удалены у всех — и из копии. */
  remove: (roomId: string, ids: string[]) => void
  /** Участник удалил то, что сервер уже стёр (lib/archive-redact): проверить права и стереть. */
  removeAuthored: (roomId: string, ids: string[], sender: string, at: number) => void
  /** Лента комнаты началась заново (синк с разрывом) — проверить пропуск. */
  scheduleWalk: (roomId: string) => void
  /** Все сохраняемые чаты — после входа и восстановления связи. */
  scheduleAll: () => void
  /** Синк идёт — продолжить отложенное. */
  kick: () => void
}

/**
 * Регистрирует обработчики Room.timeline и sync. Вызывается один раз перед
 * `matrixService.login` (matrixService копит подписки до создания клиента).
 */
export function registerMatrixListeners(
  ctx: MessengerStoreContext,
  callbacks: MatrixListenerCallbacks
): void {
  const { uiStore, chatStore } = ctx
  const current = callbacks.current ?? (() => true)
  const {
    loadDialogs,
    scheduleLoadDialogs,
    markRoomRead,
    onTokenRejected,
    refreshUnreadCounts,
    flushReadMarkers,
    archive,
    silences,
  } = callbacks

  /** Имя в уведомлении — из профиля Bastyon, а не hex-локалпарт матрикса. */
  const nameForNotice = (
    room: { getMember?: (id: string) => { name?: string } | null } | null | undefined,
    senderId: string
  ): string => {
    let address: string | null
    try {
      address = getAddressFromMatrixId(senderId)
    } catch {
      address = null
    }
    return senderDisplayName({
      profileName: address ? ctx.profileCache?.userProfiles?.[address]?.name : undefined,
      roomMemberName: room?.getMember?.(senderId)?.name,
      address,
      matrixId: senderId,
    })
  }

  /**
   * Новое приглашение — как новое сообщение: звук и уведомление. Только
   * свежее: на старте SDK сообщает и о давних приглашениях. Не звенит, если
   * чат на экране или фильтр входящих прячет пригласившего.
   */
  const noticeInvite = (room: InvitedRoom | undefined): void => {
    const roomId = room?.roomId
    const myId = matrixService.getClient()?.getUserId?.()
    if (!roomId || !myId) return
    const invite = room.getMember?.(myId)?.events?.member
    const at = getEventTs(invite)
    // Stripped invite_state может прийти без origin_server_ts. Во время
    // обычного синка переход в invite новый, при начальной загрузке это неизвестно.
    const recent = at ? Date.now() - at < SOUND_MAX_AGE : uiStore.syncState === 'SYNCING'
    if (!recent || uiStore.isChatOnScreen(roomId)) return
    const inviter = invite?.getSender?.() || ''
    void (async () => {
      if (inviter && (await silences?.(roomId, inviter).catch(() => false))) return
      if (
        !current() ||
        matrixService.getClient()?.getUserId?.() !== myId ||
        uiStore.isChatOnScreen(roomId)
      )
        return
      playSound('message')
      try {
        notifyMessage(
          inviter ? nameForNotice(room, inviter) : '',
          t('messenger.history.invitePreview')
        )
      } catch {
        /* ignore */
      }
    })()
  }

  matrixService.on(
    'Room.timeline',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- событие читается и как MatrixEvent (getId), и как сырой JSON (event_id), а room передаётся в приватный MxRoom-тип chat-store; единый строгий тип неприменим
    async (event: any, room: any, toStartOfTimeline: boolean) => {
      if (!current() || toStartOfTimeline) return
      const evType = getEventType(event)
      if (evType === 'm.reaction') {
        const roomId = getEventRoomId(event)
        const target = getEventContent(event)['m.relates_to']?.event_id
        archive?.noteRoom(roomId, typeof target === 'string' ? target : undefined)
        if (uiStore.activeChatId === roomId) {
          const client = matrixService.getClient()
          const list = chatStore.messages[roomId]
          if (client && list)
            chatStore.enrichMessagesWithReactions(room, list, client.getUserId() || '')
        }
        return
      }

      // Ключ группы и участники: от них зависит расшифровка. Сообщение могло
      // прийти раньше своего ключа и остаться заглушкой — пробуем ещё раз,
      // и превью в списке диалогов тоже.
      if (evType === 'm.room.encryption' || evType === 'm.room.member') {
        if (evType === 'm.room.member') callbacks.checkMeshPermissions?.()
        const roomId = getEventRoomId(event)
        if (roomId) {
          chatStore.retryUndecrypted(roomId)
          scheduleLoadDialogs()
          // Что не расшифровалось и потому не сохранено — теперь может.
          archive?.noteRoom(roomId)
        }
        return
      }

      // Удалили то, что сервер уже стёр: есть только в копиях на устройствах.
      const archiveRedacts = archiveRedactIds(evType, getEventContent(event))
      if (archiveRedacts.length) {
        archive?.removeAuthored(
          getEventRoomId(event),
          archiveRedacts,
          getEventSender(event),
          getEventTs(event)
        )
        return
      }

      // Redaction (удаление сообщения) — в ленте остаётся отметка, кто удалил.
      if (evType === 'm.room.redaction') {
        const roomId = getEventRoomId(event)
        const redactedId =
          (typeof event.getAssociatedId === 'function' ? event.getAssociatedId() : undefined) ||
          event.event?.redacts ||
          event.redacts ||
          (typeof event.getContent === 'function' ? event.getContent()?.redacts : undefined)
        if (roomId && typeof redactedId === 'string') {
          markDeleted(chatStore.messages[roomId], redactedId, {
            by: getEventSender(event),
            at: getEventTs(event),
          })
          // Удалили у всех — значит, и с этого устройства.
          archive?.remove(roomId, [redactedId])
          // За удаленным обращением может быть более раннее непрочитанное.
          const dialog = uiStore.dialogs.find((d) => d.id === roomId)
          if (dialog?.unreadMentionId === redactedId) {
            delete dialog.unreadMentionId
            scheduleLoadDialogs()
          }
        }
        return
      }

      // Правка — то же сообщение, а не новое: ни строки, ни звука, ни
      // уведомления. Текст меняет Event.replaced ниже.
      const editTarget = editTargetOf(event)
      if (editTarget) {
        const roomId = getEventRoomId(event)
        archive?.noteRoom(roomId, editTarget)
        scheduleLoadDialogs()
        if (uiStore.isChatOnScreen(roomId)) await markRoomRead(roomId)
        return
      }

      try {
        if (isRenderableMessageEvent(event)) {
          const roomId = getEventRoomId(event)
          if (chatStore.currentUser.id === 'me') {
            const client = matrixService.getClient()
            if (client) chatStore.currentUser.id = client.getUserId() || 'me'
          }

          const senderId = getEventSender(event)
          const isRecent = Date.now() - getEventTs(event) < SOUND_MAX_AGE
          // «Чат открыт» = виджет виден и это его комната. Свёрнутое окно с
          // выбранным чатом раньше считалось открытым: ни звука, ни бейджа, но
          // серверу уходило «прочитано» (V30).
          const onScreen = uiStore.isChatOnScreen(roomId)
          // «Без звука» (правило уведомлений комнаты) — ни звука, ни уведомления.
          const me = chatStore.currentUser.id
          if (senderId === me && getEventId(event).startsWith('$'))
            chatStore.reconcileDelivery?.(roomId)
          const muted = matrixService.isRoomMuted(roomId)
          if (senderId !== chatStore.currentUser.id && !onScreen && isRecent && !muted) {
            // Фильтр входящих может ждать профиль отправителя — лента не ждёт.
            void (async () => {
              if (await silences?.(roomId, senderId).catch(() => false)) return
              if (!current() || chatStore.currentUser.id !== me) return
              const dialog = uiStore.dialogs.find((d) => d.id === roomId)
              if (dialog?.muted) return
              if (dialog?.mentionsOnly || hasMentionsTag(room?.tags)) {
                const address = getAddressFromMatrixId(me)
                if (!address) return
                const message = await chatStore.mapEventToMessage(event, false).catch(() => null)
                if (
                  !message ||
                  message.deleted ||
                  !findMentions(message.text).some((match) => match.address === address)
                )
                  return
              }
              if (
                !current() ||
                chatStore.currentUser.id !== me ||
                uiStore.isChatOnScreen(roomId) ||
                matrixService.isRoomMuted(roomId)
              )
                return
              playSound('message')
              // Браузерное уведомление о новом сообщении (если вкладка в фоне
              // и пользователь включил браузерные уведомления). Текст —
              // человеческое описание, а не шифротекст (S41).
              try {
                notifyMessage(nameForNotice(room, senderId), notificationPreviewFor(event))
              } catch {
                /* ignore */
              }
            })()
          }

          // Only a fresh timeline event can exercise a one-shot permission.
          // History mapping, previews and archive recovery have no send side effects.
          const exchange = senderId !== me && isRecent && callbacks.waitingForMesh?.(roomId)
          const mapped = exchange ? chatStore.mapEventToMessage(event) : null
          if (mapped)
            void mapped
              .then((msg) => {
                if (current() && chatStore.currentUser.id === me && msg)
                  return callbacks.replyToBinding?.(msg)
              })
              .catch(() => {})
          if (uiStore.activeChatId === roomId) {
            const msg = await (mapped ?? chatStore.mapEventToMessage(event))
            if (
              !msg ||
              !current() ||
              chatStore.currentUser.id !== me ||
              uiStore.activeChatId !== roomId
            )
              return
            // Пока расшифровывали, копия своего события могла дойти до сервера и
            // получить настоящий id — иначе в ленту легла бы вторая, `~`-копия.
            const currentId = getEventId(event)
            if (currentId !== msg.id && currentId.startsWith('$')) msg.id = currentId
            if (!chatStore.messages[roomId]) chatStore.messages[roomId] = []
            if (!chatStore.messages[roomId].find((m) => m.id === msg.id))
              chatStore.messages[roomId].push(msg)
            chatStore.watchUndecrypted(roomId)
            const c = matrixService.getClient()
            if (c)
              chatStore.enrichMessagesWithReactions(
                room,
                chatStore.messages[roomId],
                c.getUserId() || ''
              )

            if (onScreen) await markRoomRead(roomId)
          }

          if (!current() || chatStore.currentUser.id !== me) return
          archive?.noteRoom(roomId)
          scheduleLoadDialogs()
        }
      } catch (e) {
        log.error('Ошибка в Room.timeline:', e)
      }
    }
  )

  // Сообщение исправили (или правку отменили): меняем его в ленте, в строке
  // списка и в копии на устройстве.
  matrixService.on(
    'Event.replaced',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- MatrixEvent передаётся в приватный MxEvent-тип chat-store, как в Room.timeline выше
    (event: any) => {
      void chatStore.applyEdit(event)
      archive?.noteRoom(getEventRoomId(event), getEventId(event))
      scheduleLoadDialogs()
    }
  )

  // Своё событие дошло до сервера: SDK сменил id его копии `~…` на настоящий `$…`.
  matrixService.on(
    'Room.localEchoUpdated',
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- MatrixEvent передаётся в приватный MxEvent-тип chat-store, как в Room.timeline выше
    (event: any, _room: unknown, oldEventId?: string) => {
      void chatStore.adoptLocalEcho(event, oldEventId)
      // Своё сообщение получило настоящий id — теперь его можно сохранить.
      archive?.noteRoom(getEventRoomId(event))
      // В списке у последнего сообщения «…» сменится на «✓»: новых событий
      // ленты при этом нет, сам список о подтверждении не узнал бы.
      scheduleLoadDialogs()
    }
  )

  // Новая комната — приглашение в чат или группу — приходит без событий
  // ленты: список показывал её только после чего-нибудь ещё. Туда же — своё
  // членство (вступил, вышел на другом устройстве) и новое название группы.
  const reloadDialogs = (): void => scheduleLoadDialogs()
  matrixService.on('Room', reloadDialogs)
  matrixService.on('Room.name', reloadDialogs)
  // Чат закрепили или открепили на другом устройстве (метки комнаты).
  matrixService.on('Room.tags', reloadDialogs)
  matrixService.on(
    'Room.myMembership',
    (room?: InvitedRoom, membership?: string, prevMembership?: string) => {
      callbacks.checkMeshPermissions?.()
      // Приглашение приняли — число сразу, список соберётся позже.
      refreshUnreadCounts?.()
      reloadDialogs()
      if (membership === 'invite' && prevMembership !== 'invite') noticeInvite(room)
      // Приглашение приняли — в окне чата или на другом устройстве. У открытого
      // чата до этого не было ленты: у приглашённого её нет. Теперь — история.
      const roomId = room?.roomId
      if (!roomId || membership !== 'join' || prevMembership !== 'invite') return
      if (uiStore.activeChatId !== roomId) return
      void chatStore.loadMessages(roomId).then(() => {
        if (current()) return markRoomRead(roomId)
      })
    }
  )

  // Синк пришёл с разрывом: SDK начал ленту комнаты заново, пропущенное —
  // только на сервере, копия догрузит его сама.
  matrixService.on('Room.timelineReset', (room?: { roomId?: string }) => {
    if (room?.roomId) archive?.scheduleWalk(room.roomId)
  })

  // Квитанции о прочтении: по ним пересчитываются галочки «✓✓» (use-read-receipts).
  matrixService.on('Room.receipt', (_event: unknown, room?: { roomId?: string }) => {
    if (room?.roomId) chatStore.noteReceipt(room.roomId)
    // Своя квитанция (в том числе с другого устройства): чат дочитан.
    refreshUnreadCounts?.()
  })

  matrixService.on(
    'sync',
    (state: string, prevState?: string | null, data?: { error?: unknown }) => {
      uiStore.syncState = state
      // Вернулись в приложение, и опрос на старом соединении оборвался
      // (MatrixHttpPlugin на Android обрывает его сам): SDK выждал бы 2–7 с
      // перед проверкой связи. Только сразу после возврата: со сбоящим
      // сервером SDK через три неудачи сам уходит в ERROR и паузы.
      if (state === 'RECONNECTING' && msSinceForeground() < FOREGROUND_RETRY_WINDOW_MS) {
        matrixService.getClient()?.retryImmediately?.()
      }
      if (state === 'ERROR') {
        const reason = matrixFailure('sync', data?.error)
        // Устройство без сети — это не сбой сервера: так и пишем.
        if (isOfflineNow() && reason.kind !== 'token') {
          uiStore.setSyncError(() => t('common.offline'))
          uiStore.syncErrorDetail = matrixDiagnostic({
            stage: 'sync',
            kind: 'network',
            detail: 'offline',
          })
          return
        }
        uiStore.setSyncError(() => matrixFailureMessage(reason))
        uiStore.syncErrorDetail = matrixDiagnostic(reason)
        // В кольцо последних ошибок — оно уходит в «Сведения о приложении».
        if (prevState !== 'ERROR') log.error('Ошибка синхронизации:', reason.kind, reason.detail)
        if (reason.kind === 'token') onTokenRejected?.()
        return
      }
      // Связь вернулась: то, что не расшифровалось без сети (профили с ключами
      // не загрузились), пробуем снова.
      if (state === 'SYNCING' && (prevState === 'ERROR' || prevState === 'RECONNECTING')) {
        chatStore.retryUndecrypted()
        scheduleLoadDialogs()
        archive?.scheduleAll()
      }
      // Баннер «Ошибка синхронизации» раньше гас только на 'PREPARED', а он
      // бывает раз за жизнь клиента — после восстановления связи (SYNCING)
      // надпись висела навсегда (S38).
      if (state === 'PREPARED' || state === 'SYNCING' || state === 'CATCHUP') {
        uiStore.syncError = null
        uiStore.syncErrorDetail = null
      }
      // Ответ синка принёс числа непрочитанных: прочитали на другом устройстве
      // или список встал из кэша — событий ленты при этом нет.
      if (state === 'SYNCING') {
        callbacks.onSynced?.()
        if (prevState === 'PREPARED' && uiStore.dialogs.some((d) => d.invite)) scheduleLoadDialogs()
        refreshUnreadCounts?.()
        flushReadMarkers?.()
        archive?.kick()
      }
      if (state === 'PREPARED') {
        loadDialogs(true).then(() => {
          if (!current()) return
          uiStore.dialogsLoadedOnce = true
          archive?.scheduleAll()
        })
      }
    }
  )
}
