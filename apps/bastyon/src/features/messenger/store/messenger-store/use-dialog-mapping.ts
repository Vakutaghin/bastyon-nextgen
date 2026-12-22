// Маппинг matrix-комнаты в Dialog для списка диалогов: имя/аватар/verified
// собеседника (комната → участник → кэш профилей → matrix-профиль), последнее
// сообщение из таймлайна и счётчик непрочитанных. Вынесено из messenger-store,
// чтобы логику можно было гонять на фейковой комнате без pinia/Matrix.

import { t } from '@/i18n'
import { peekUserName } from '@/services/user-names'
import { isUserVerified } from '@/helpers/profile/is-user-verified'
import { userMark, type UserMark } from '@/helpers/profile/user-mark'

import { matrixService } from '../../services/matrix-service'
import type { Dialog, DialogGroup, Message } from '../../types'
import {
  departedDirectPeer,
  chatUserAvatar,
  chatUserName,
  editTargetOf,
  getAddressFromMatrixId,
  getEventId,
  getEventTs,
  getRoomTimelineEvents,
  isMessageEvent,
  getMatrixId,
  tetatetid,
  isTetatetchat,
} from '../../helpers'
import { groupMembers, membersTitle, previewMemberIds, readGroupState } from '../../lib/group-chat'
import { PCRYPTO_DIALOG_TIMEOUT } from '../consts'
import { groupPlaintextReason } from '../messenger-chat-store/encryption-rule'
import type { MessengerStoreContext } from './types'
import { findUnreadMention } from './unread-mentions'
import { hasMentionsTag } from '../../lib/group-notifications'
import { pinOrderFromTags } from '../../lib/chat-pins'

/**
 * Участник комнаты в «старом» (loose) виде, как его отдаёт matrix-сервер в раннере:
 * 4-аргументный `getAvatarUrl` и прямое поле `avatarUrl` — то, чего нет в строгом
 * `RoomMember` из текущего matrix-js-sdk.
 */
/**
 * Имя личной комнаты Bastyon: `#` и SHA-224 от двух matrix-id (`tetatetid`).
 * Человеку оно ничего не говорит, в списке чатов его не показываем.
 */
const TETATET_ROOM_NAME = /^#[0-9a-f]{56}$/i

interface DialogMember {
  userId: string
  name?: string
  membership?: string
  avatarUrl?: string | null
  getAvatarUrl?: (baseUrl: string, w: number, h: number, method: string) => string | undefined
}

// room остаётся `any`: объект приходит из matrix-сервера через legacy-API (4-арг
// `getAvatarUrl`, поле `avatarUrl` у участника, строковый аргумент
// `getUnreadNotificationCount('ns.total')`), который не моделируется строгим
// `Room` из matrix-js-sdk; строгий тип дал бы каскад ошибок арности/перечислений.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- legacy loose Matrix Room API, не покрытый типами matrix-js-sdk
type LooseRoom = any

export function useDialogMapping(ctx: MessengerStoreContext) {
  const { uiStore, chatStore, profileCache } = ctx

  /**
   * Прочитано до конца: моя отметка стоит на последнем событии ленты или оно
   * моё. Число сервера отстаёт от отметки, пока она в пути, а после своего
   * сообщения с другого устройства может и не обнулиться
   * (matrix-org/synapse#14837): прочитанный чат так и висел в счётчике.
   */
  const isReadToEnd = (room: LooseRoom): boolean => {
    const me = matrixService.getClient()?.getUserId?.()
    if (!me || typeof room.hasUserReadEvent !== 'function') return false
    const events = getRoomTimelineEvents(room)
    for (let i = events.length - 1; i >= 0; i--) {
      const id = getEventId(events[i])
      if (id.startsWith('$')) return !!room.hasUserReadEvent(me, id)
    }
    return false
  }

  /**
   * Непрочитанные по числам сервера; у открытого и дочитанного чата — ноль.
   * Приглашение — новое сообщение, как в переписке: в счётчике на кнопке чата
   * и на значке приложения, в списке — «1». Сколько в нём сообщений, до
   * вступления не узнать, а сервер его не считает вовсе — была лишь точка, и
   * приглашение легко было не заметить.
   */
  const unreadCountOf = (room: LooseRoom): number => {
    if (uiStore.isChatOnScreen(room.roomId)) return 0
    const count =
      room.getUnreadNotificationCount('total') || room.getUnreadNotificationCount('ns.total') || 0
    if (room.getMyMembership?.() === 'invite') return Math.max(count, 1)
    return count > 0 && isReadToEnd(room) ? 0 : count
  }

  // Карточка заменяется при изменении ленты. Не повторяем расшифровку на
  // каждую чужую квитанцию и не задерживаем открытие списка остальных комнат.
  const scanned = new WeakSet<Dialog>()
  function refreshReadState(dialog: Dialog, room: LooseRoom) {
    if (dialog.invite || (!dialog.group && !dialog.hasUnread)) return
    const me = matrixService.getClient()?.getUserId?.()
    if (!me) return
    const isRead =
      typeof room.hasUserReadEvent === 'function'
        ? (id: string) => !!room.hasUserReadEvent(me, id)
        : undefined
    if (dialog.hasUnread && dialog.lastMessage && isRead?.(dialog.lastMessage.id))
      delete dialog.hasUnread
    if (!dialog.group) return
    const cleared = () =>
      uiStore.isChatOnScreen(dialog.id) || (!dialog.unreadCount && !dialog.hasUnread)
    if (cleared() || (dialog.unreadMentionId && isRead?.(dialog.unreadMentionId))) {
      delete dialog.unreadMentionId
      if (cleared()) return
    }
    if (scanned.has(dialog)) return
    scanned.add(dialog)
    const list = uiStore.dialogs
    const canceled = () => cleared() || list !== uiStore.dialogs
    void findUnreadMention(
      dialog,
      getRoomTimelineEvents(room),
      me,
      isRead,
      chatStore.mapEventToMessage,
      canceled
    ).then((id) => {
      if (canceled()) return
      if (id && !isRead?.(id)) dialog.unreadMentionId = id
      else delete dialog.unreadMentionId
    })
  }

  /**
   * Счётчики списка — по свежим числам, без пересборки списка. Число меняется
   * и без новых сообщений: переписку прочитали на другом устройстве, а после
   * смены аккаунта список сначала встаёт из кэша прошлого раза. Список
   * пересобирался только по новому сообщению, и значки на кнопке чата и в
   * шапке оставались прежними.
   */
  const refreshUnreadCounts = (): void => {
    for (const dialog of uiStore.dialogs) {
      const room = matrixService.getRoom(dialog.id)
      if (!room) continue
      // Приглашение приняли — строка больше не приглашение, и «1» от него уходит.
      if (dialog.invite && room.getMyMembership?.() === 'join') delete dialog.invite
      const count = unreadCountOf(room)
      if (dialog.unreadCount !== count) dialog.unreadCount = count
      refreshReadState(dialog, room)
    }
  }

  /** Собеседник личного чата: комната → участник → кэш профилей → matrix-профиль. */
  const directPartner = async (
    room: LooseRoom,
    otherMember?: DialogMember
  ): Promise<Dialog['partner']> => {
    const partnerId = otherMember ? otherMember.userId : room.roomId
    const member = room.getMember ? room.getMember(partnerId) : null

    // Резолв аватара: участник → комната → Matrix профиль
    let avatarUrl: string | undefined = undefined
    if (member?.getAvatarUrl)
      avatarUrl = member.getAvatarUrl(matrixService.getBaseUrl(), 40, 40, 'crop')
    if (!avatarUrl && member?.avatarUrl)
      avatarUrl = chatStore.getMatrixAvatarUrl(member.avatarUrl, 40)
    if (!avatarUrl && room.getAvatarUrl)
      avatarUrl = room.getAvatarUrl(matrixService.getBaseUrl(), 40, 40, 'crop')
    if (!avatarUrl && otherMember?.getAvatarUrl)
      avatarUrl = otherMember.getAvatarUrl(matrixService.getBaseUrl(), 40, 40, 'crop')
    if (!avatarUrl && otherMember?.avatarUrl)
      avatarUrl = chatStore.getMatrixAvatarUrl(otherMember.avatarUrl, 40)

    let name: string = room.name || otherMember?.name || t('appMsg.messenger.chat')
    if (member?.name) name = member.name
    let avatar = avatarUrl
    let verified = false
    let mark: UserMark | null = null

    // Резолв из кэша профилей
    const address = getAddressFromMatrixId(partnerId)
    if (address) {
      if (!profileCache.userProfiles[address]) profileCache.fetchProfiles([address])
      const p = profileCache.userProfiles[address]
      // Профиля ещё нет (запуск, нет сети) — логин из общего кэша имён, он
      // помнит и прошлые запуски.
      const saved = p ? '' : peekUserName(address)
      if (p?.name) {
        name = p.name
      } else if (saved) {
        name = saved
      } else {
        // Логин ещё не подгрузился (свежий аккаунт / лаг распространения имени
        // по нодам), а у matrix-юзера нет displayname — поэтому name сейчас
        // равен hex-локалпарту matrix-id. Показываем читаемый Bastyon-адрес
        // вместо сырого hex; как только профиль резолвится, profile-watcher
        // перезагрузит диалоги и подставит логин.
        const localpart = partnerId.slice(1).split(':')[0]
        if (name === localpart || TETATET_ROOM_NAME.test(name)) name = address
      }
      const url = chatUserAvatar(address, profileCache.userProfiles)
      if (url) avatar = url
      verified = isUserVerified(p, address)
      mark = userMark(p, address)
    }

    // Собеседник ещё не известен — вместо него id комнаты, профиля у неё нет.
    if (!avatar && partnerId.startsWith('@')) {
      const client = matrixService.getClient()
      if (client?.getProfileInfo) {
        try {
          const profile = await client.getProfileInfo(partnerId)
          const matrixAvatar = chatStore.getMatrixAvatarUrl(profile?.avatar_url, 40)
          if (matrixAvatar) avatar = matrixAvatar
          if (profile?.displayname && !name) name = profile.displayname
        } catch {
          /* ignore */
        }
      }
    }

    // Собеседника не нашли (участники ещё не пришли с синком) — хотя бы не хэш.
    if (TETATET_ROOM_NAME.test(name)) name = t('appMsg.messenger.chat')

    return { id: partnerId, name, avatar, verified, mark }
  }

  /**
   * Группа: название и картинка самой комнаты. Без картинки список рисует
   * мозаику из участников — аватар одного из них выдавал группу за личный чат.
   */
  const groupPartner = (
    room: LooseRoom,
    myId: string,
    summaryCount: number
  ): { partner: Dialog['partner']; group: DialogGroup } => {
    const state = readGroupState(room, (mxc) => chatStore.getMatrixAvatarUrl(mxc, 96))
    const members = groupMembers(room)
    const previewIds = previewMemberIds(members, myId)

    // Имена и аватары мозаики — из профилей Bastyon.
    const missing = previewIds
      .map((id) => getAddressFromMatrixId(id))
      .filter((a): a is string => !!a && !profileCache.userProfiles[a])
    if (missing.length) profileCache.fetchProfiles(missing)

    // Участники грузятся лениво: число из сводки комнаты точнее загруженного списка.
    const memberCount = Math.max(summaryCount || 0, members.length, 1)
    const name =
      state.name ||
      membersTitle(
        previewIds.map((id) =>
          chatUserName(id, profileCache.userProfiles, room.getMember?.(id)?.name)
        ),
        memberCount - 1
      )
    const group: DialogGroup = { memberCount, previewIds }
    if (state.isPublic) group.isPublic = true
    // Тот же состав и то же правило, что при отправке (use-message-sending).
    const plaintext = groupPlaintextReason(
      room,
      chatStore.getOrderedMemberIds(room, Date.now()).length
    )
    if (plaintext) group.unencrypted = plaintext
    if (state.topic) group.topic = state.topic
    return {
      partner: { id: room.roomId, name, avatar: state.avatar, verified: false, mark: null },
      group,
    }
  }

  const mapRoomToDialog = async (room: LooseRoom): Promise<Dialog> => {
    if (room?.loadMembersIfNeeded) {
      try {
        await room.loadMembersIfNeeded()
      } catch {
        /* ignore */
      }
    }

    const timelineEvents = getRoomTimelineEvents(room)
    const myUserId = matrixService.getClient()?.getUserId()
    const joinedMembers = room.getJoinedMembers()
    // Прямой чат определяем по сумме joined + invited (== 2), а не только по
    // joined. У свежесозданного DM собеседник ещё лишь приглашён (особенно если
    // он ни разу не заходил в мессенджер и matrix-аккаунта у него по сути нет),
    // поэтому joined == 1 и чат ошибочно выглядел как группа.
    const memberCount =
      typeof room.getInvitedAndJoinedMemberCount === 'function'
        ? room.getInvitedAndJoinedMemberCount()
        : joinedMembers.length
    // Личная комната, из которой собеседник вышел, — тоже личная: по составу
    // (вступившие + приглашённые = 1) она выглядела группой, и в списке вместо
    // ника стояло имя комнаты «#<sha224>». Признак — как у прежнего клиента.
    const isTetatet = isTetatetchat(room)
    // Группа на двоих — всё равно группа: прежний клиент называет группы с «@».
    // Личная комната, где собеседник ещё не пришёл с синком, узнаётся по имени-хэшу.
    const roomName = typeof room.name === 'string' ? room.name : ''
    const invited = room.getMyMembership?.() === 'invite'
    const myMemberEvent = myUserId ? room.getMember?.(myUserId)?.events?.member : null
    const sender = invited ? myMemberEvent?.getSender?.() : undefined
    const directInvite =
      !!sender &&
      (myMemberEvent?.getContent?.()?.is_direct === true ||
        isTetatet ||
        (myUserId && roomName === `#${tetatetid(getMatrixId(myUserId), getMatrixId(sender))}`))
    const isDirect =
      directInvite ||
      isTetatet ||
      TETATET_ROOM_NAME.test(roomName) ||
      (memberCount === 2 && !roomName.startsWith('@'))

    let otherMember = joinedMembers.find((m: DialogMember) => m.userId !== myUserId)
    if (!otherMember) {
      otherMember = room.currentState
        .getMembers()
        .find(
          (m: DialogMember) =>
            m.userId !== myUserId &&
            (m.membership === 'join' ||
              m.membership === 'invite' ||
              (isTetatet && m.membership === 'leave'))
        )
    }

    let partner: Dialog['partner']
    let group: DialogGroup | undefined
    if (isDirect) {
      partner = await directPartner(room, directInvite ? { userId: sender } : otherMember)
    } else {
      ;({ partner, group } = groupPartner(room, myUserId || '', memberCount))
    }

    chatStore.ensurePcryptoInitialized()
    if (!chatStore.pcryptoService && uiStore.isInitInProgress)
      await chatStore.waitForPcrypto(PCRYPTO_DIALOG_TIMEOUT)

    let lastMessage: Message | undefined = undefined
    // Правка последнего сообщения, которого в ленте комнаты ещё нет.
    let lastEdit: LooseRoom = null
    for (let i = timelineEvents.length - 1; i >= 0; i--) {
      if (!lastEdit && editTargetOf(timelineEvents[i])) lastEdit = timelineEvents[i]
      if (!isMessageEvent(timelineEvents[i])) continue
      const mapped = await chatStore.mapEventToMessage(timelineEvents[i], false)
      if (mapped) {
        lastMessage = mapped
        break
      }
    }
    if (!lastMessage && lastEdit) {
      lastMessage = (await chatStore.mapEditPreview(lastEdit)) ?? undefined
    }

    // Чат создал собеседник, а нас только пригласили: до вступления (кнопкой
    // «Принять» или сразу при открытии — как в настройках) Matrix ленту не отдаёт, и чат с новыми сообщениями стоял в
    // самом низу списка. Его время — время приглашения, как в прежнем клиенте.
    const inviteTime = invited ? getEventTs(myMemberEvent) : 0
    const createdAt =
      inviteTime ||
      (timelineEvents.length
        ? Math.min(...timelineEvents.map(getEventTs))
        : getEventTs(myMemberEvent) || undefined)
    // Кто пригласил — в списке «Приглашение в чат» вместо пустой строки.
    const invitedBy = invited ? myMemberEvent?.getSender?.() || partner.id : ''

    const unreadCount = unreadCountOf(room)

    // Личный чат, который начали вы: фильтр входящих (lib/chat-screen) его не прячет.
    const creator = isDirect
      ? room.currentState?.getStateEvents?.('m.room.create', '')?.getSender?.()
      : undefined
    const startedByMe = !!creator && creator === myUserId

    const muted = matrixService.isRoomMuted(room.roomId)
    const mentionsOnly = !!group && !invited && hasMentionsTag(room.tags)
    const pinned = invited ? undefined : pinOrderFromTags(room.tags)
    // Без звука сервер непрочитанные не считает: новое видно по отметке прочтения.
    // Приглашение считается само (unreadCountOf).
    const hasUnread =
      !uiStore.isChatOnScreen(room.roomId) &&
      (muted || (mentionsOnly && !unreadCount)) &&
      !!lastMessage &&
      !!myUserId &&
      lastMessage.senderId !== myUserId &&
      typeof room.hasUserReadEvent === 'function' &&
      !room.hasUserReadEvent(myUserId, lastMessage.id)

    return {
      id: room.roomId,
      partner,
      unreadCount,
      lastMessage,
      createdAt,
      ...(group ? { group } : {}),
      ...(departedDirectPeer(room, myUserId) ? { peerLeft: true } : {}),
      ...(muted ? { muted } : {}),
      ...(mentionsOnly ? { mentionsOnly } : {}),
      ...(hasUnread ? { hasUnread } : {}),
      ...(invited ? { invite: { by: invitedBy } } : {}),
      ...(startedByMe ? { startedByMe } : {}),
      ...(pinned !== undefined ? { pinned } : {}),
    }
  }

  return { mapRoomToDialog, refreshUnreadCounts }
}

export type DialogMapping = ReturnType<typeof useDialogMapping>
