import { watch } from 'vue'
import type { useAuthStore } from '@/blockchain'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import { isUserVerified } from '@/helpers/profile/is-user-verified'
import { userMark } from '@/helpers/profile/user-mark'
import { requireAuth } from '@/composables/use-auth-gate'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { MatrixService, matrixService } from '../../services/matrix-service'
import { parseProfileKeys, resolveMatrixHost } from '../../helpers'
import { findExistingRoomByAddress } from '../../room-helpers'
import { isNotInRoomError } from '../../lib/invite-error'
import { MESSENGER_KEYS_COUNT } from '../consts'
import type { MessengerStoreContext } from './types'

interface DirectChatActions {
  authStore: ReturnType<typeof useAuthStore>
  session: () => number
  ensureLiveClient: () => Promise<ReturnType<typeof matrixService.getClient>>
  openMessenger: () => Promise<void>
  initMatrix: () => Promise<void>
  waitForFirstSync: () => Promise<void>
  openChat: (chatId: string, reviewInvite: boolean) => Promise<void>
  loadDialogs: (silent: boolean) => Promise<void>
  sendMessage: (chatId: string, text: string) => Promise<void | false>
}

export function useDirectChats(
  { uiStore, profileCache }: MessengerStoreContext,
  actions: DirectChatActions
) {
  const {
    authStore,
    session,
    ensureLiveClient,
    openMessenger,
    initMatrix,
    waitForFirstSync,
    openChat,
    loadDialogs,
    sendMessage,
  } = actions
  /**
   * Адреса, для которых прямо сейчас создаётся комната. Без этого два быстрых
   * клика по «Начать чат» создавали ДВЕ комнаты с одним собеседником (S40).
   */
  const startingChats = new Map<string, Promise<string | null>>()

  const start = async (
    address: string,
    current: () => boolean = () => true
  ): Promise<string | null> => {
    if (!address || !authStore.isUserAuthenticated) return null
    const inFlight = startingChats.get(address)
    if (inFlight) return inFlight
    const owner = session()
    const run = startChatWithAddressInner(address, current)
      .then((id) => {
        if (owner !== session() || !current()) return null
        if (!id) appToast.error({ message: t('messenger.chatNotReady') })
        return id
      })
      .catch((error: unknown) => {
        if (owner !== session() || !current()) return null
        appToast.error({
          message: t(
            isNotInRoomError(error) ? 'messenger.chatAccessDenied' : 'messenger.startChatFailed'
          ),
        })
        return null
      })
      .finally(() => {
        if (owner === session()) startingChats.delete(address)
      })
    startingChats.set(address, run)
    return run
  }

  const partnerMatrixId = (address: string): string =>
    `@${matrixService.addressToHex(address).toLowerCase()}:${resolveMatrixHost()}`

  const startChatWithAddressInner = async (
    address: string,
    current: () => boolean
  ): Promise<string | null> => {
    const run = session()
    uiStore.lastTargetAddress = address
    try {
      await profileCache.fetchProfiles([address])
    } catch {
      /* ignore */
    }
    if (!current() || run !== session()) return null
    if (!uiStore.isFullScreen) await openMessenger()
    if (
      !current() ||
      run !== session() ||
      (!matrixService.getClient() && !uiStore.isInitInProgress)
    )
      return null
    const client = await ensureLiveClient()
    if (!current() || run !== session() || !client || client !== matrixService.getClient())
      return null

    const partnerId = partnerMatrixId(address)

    let roomId = await findExistingRoomByAddress(address)
    if (!current() || run !== session() || client !== matrixService.getClient()) return null
    if (!roomId) {
      roomId = await matrixService.createDirectRoom(partnerId)
      if (run !== session() || client !== matrixService.getClient()) return null
      if (roomId) {
        const profile = profileCache.userProfiles[address]
        const partnerName = profile?.name || address || ''
        const imgCandidate = profile?.i || profile?.avatar
        const img = typeof imgCandidate === 'string' ? imgCandidate : undefined
        const partnerAvatar = img ? resolveImageUrl(img) : undefined

        uiStore.prependDialog({
          id: roomId,
          partner: {
            id: partnerId,
            name: partnerName,
            avatar: partnerAvatar,
            verified: isUserVerified(profile, address),
            mark: userMark(profile, address),
          },
          unreadCount: 0,
          lastMessage: undefined,
          createdAt: Date.now(),
        })
      }
    }
    return roomId || null
  }

  /** Собеседник опубликовал ключи мессенджера: как прежний клиент, все двенадцать. */
  const partnerHasKeys = (address: string): boolean => {
    const keys = profileCache.userProfiles[address]?.k
    return parseProfileKeys(typeof keys === 'string' ? keys : '').length >= MESSENGER_KEYS_COUNT
  }

  /**
   * Первое сообщение новому собеседнику. Комната создаётся только сейчас: по
   * «Начать чат» она появлялась у собеседника пустым приглашением, даже если
   * ему так ничего и не написали. Прежний клиент тоже создаёт её с первым
   * сообщением.
   */
  const sendToNewChat = async (text: string): Promise<boolean> => {
    const address = uiStore.lastTargetAddress
    if (!address || !text.trim()) return false
    const run = session()
    const selection = openingProfile
    const stillWriting = () =>
      selection === openingProfile &&
      run === session() &&
      uiStore.inviteViewActive &&
      uiStore.lastTargetAddress === address
    try {
      await profileCache.fetchProfiles([address])
    } catch {
      /* ниже скажем, что ключей нет */
    }
    if (!stillWriting()) return false
    // Без ключей собеседника сообщение не зашифровать — комната осталась бы пустой.
    if (!partnerHasKeys(address)) {
      // Профиль не пришёл — о ключах ничего не известно, это не «не опубликовал».
      const message = profileCache.isUnresolved(address)
        ? t('appMsg.messenger.recipientKeysUnavailable')
        : t('appMsg.messenger.recipientNoKeys')
      appToast.error({ message })
      return false
    }
    const roomId = await start(address, stillWriting)
    if (!stillWriting() || !roomId) return false
    // Шифровать можно, когда синк принёс комнату с обоими участниками. Без
    // собеседника в комнате сообщение ушло бы групповым, ключом для одного
    // себя, и собеседник его не расшифровал бы. Не дождались — текст остаётся
    // в поле, повтор найдёт уже созданную комнату.
    await matrixService.joinIfInvited(roomId)
    if (!stillWriting()) return false
    const partnerInRoom = await MatrixService.waitForMember(
      () => matrixService.getRoom(roomId),
      partnerMatrixId(address)
    )
    if (!stillWriting()) return false
    if (!partnerInRoom) {
      appToast.error({ message: t('messenger.chatNotReady') })
      return false
    }
    switchToChatAndLoad(roomId)
    return (await sendMessage(roomId, text)) !== false
  }

  const switchToChatAndLoad = (roomId: string, reviewInvite = false): void => {
    const run = session()
    // Активируем и начинаем загрузку за один шаг. Отложенная загрузка могла
    // снова сделать чат активным уже после закрытия окна.
    void openChat(roomId, reviewInvite).then(() => {
      if (run === session()) return loadDialogs(true)
    })
  }

  let openingProfile = 0
  watch(
    () => [uiStore.activeChatId, uiStore.inviteViewActive, uiStore.isOpen || uiStore.isFullScreen],
    ([id, invite, visible], [previousId, previousInvite]) => {
      if (!visible || id !== previousId || invite !== previousInvite) openingProfile++
    },
    { flush: 'sync' }
  )
  const openInviteWithAddress = async (
    address: string,
    preloadedProfile?: UserProfile | null
  ): Promise<void> => {
    if (!address) return
    // Гость нажал «Начать чат» у поста или в профиле: раньше ничего не
    // происходило. Теперь — окно входа, после входа тот же чат.
    if (!authStore.isUserAuthenticated) {
      requireAuth(() => void openInviteWithAddress(address, preloadedProfile))
      return
    }

    const owner = authStore.address
    const run = session()
    const request = ++openingProfile
    const current = () =>
      run === session() &&
      owner === authStore.address &&
      request === openingProfile &&
      (uiStore.isOpen || uiStore.isFullScreen)
    if (preloadedProfile?.address === address) profileCache.userProfiles[address] = preloadedProfile
    const profile = profileCache.fetchProfiles([address]).catch(() => undefined)
    // openMessenger уже запускает вход. Полноэкранный Classic скрывает
    // виджет, поэтому в этом режиме отдельно проверяем готовность Matrix.
    await Promise.all([profile, uiStore.isFullScreen ? initMatrix() : openMessenger()])
    if (!current()) return
    await waitForFirstSync()
    if (!current()) return
    const existingRoomId = await findExistingRoomByAddress(address, true)
    if (!current()) return
    if (existingRoomId) {
      switchToChatAndLoad(existingRoomId, true)
      return
    }
    uiStore.showInvite(address)
  }

  return {
    startChatWithAddress: (address: string) => start(address),
    sendToNewChat,
    openInviteWithAddress,
    switchToChatAndLoad,
    clearInviteTarget() {
      // Карточка приглашения и канал открываются без смены activeChatId.
      // Их выбор тоже отменяет переход из профиля, еще ожидающий синка.
      openingProfile++
      uiStore.clearInviteTarget()
    },
    reset() {
      startingChats.clear()
      openingProfile++
    },
  }
}
