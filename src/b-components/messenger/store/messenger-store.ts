// Главный стор мессенджера — координация подсторов и инициализация Matrix
// Всю тяжёлую логику делегирует в messenger-chat-store, messenger-ui-store и messenger-profile-cache

import type { MatrixEvent } from 'matrix-js-sdk'
import { defineStore, storeToRefs } from 'pinia'
import { computed, onScopeDispose, watch } from 'vue'

import { useAuthStore } from '@/blockchain'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import type { Dialog } from '../types'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import { onAppForeground } from '@/helpers/common/app-foreground'
import { onNetworkBack } from '@/helpers/api/reachability'
import { isUserVerified } from '@/helpers/profile/is-user-verified'
import { userMark } from '@/helpers/profile/user-mark'
import { logger } from '@/services/logger'
import { t } from '@/i18n'

import { MatrixService, matrixService } from '../services/matrix-service'
import { isMeshDialogId } from '@/mesh/ids'
import { nextPinOrder } from '../lib/chat-pins'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'

import { getAddressFromMatrixId, parseProfileKeys, resolveMatrixHost } from '../helpers'
import { findExistingRoomByAddress, getPartnerMatrixId } from '../room-helpers'

import {
  DECRYPTED_CACHE_WAIT_TIMEOUT,
  LOGIN_RETRY_MAX_DELAY,
  LOGIN_RETRY_MIN_DELAY,
  PROFILE_UPDATE_DEBOUNCE,
  MESSENGER_KEYS_COUNT,
} from './consts'

const log = logger.scope('[MessengerStore]')
import { useMessengerUiStore } from './messenger-ui-store'
import { useMessengerProfileCache } from './messenger-profile-cache'
import { useMessengerChatStore } from './messenger-chat-store'
import { useMessengerChannelsStore } from './messenger-channels-store'
import { useMessengerPrivacyStore } from './messenger-privacy-store'
import { useMessengerScreenStore } from './messenger-screen-store'
import { CHAT_PRIVACY_ACCOUNT_DATA } from '../lib/chat-privacy'
import { ARCHIVE_PREFS_KEY, useMessengerArchiveStore } from './messenger-archive-store'
import { useArchiveSync } from './messenger-store/use-archive-sync'
import { chatArchiveAPI } from '@/db/apis/chat-archive-api'
import { settingsAPI } from '@/db/apis/settings-api'
import { useMediaLibraryStore } from '@/stores/media-library-store'
import { MEDIA_LIBRARY_ACCOUNT_DATA } from '@/services/media-library/media-library-doc'
import { CHANNELS_ACCOUNT_DATA, channelChatId, isChannelChatId } from '../lib/channels'
import { isNotInRoomError } from '../lib/invite-error'
import { canRedactOthers } from '../lib/redaction-rights'
import { markDeleted } from '../lib/chat-history'
import { chatActivityOf, listActivityOf } from '../lib/messenger-activity'
import type { MessengerStoreContext } from './messenger-store/types'
import {
  olderDirectInvites,
  declineOlderDirectInvite,
  resolveInviteTimes,
} from '../lib/direct-invites'
import { loadDialogsSnapshot, saveDialogsSnapshot } from './messenger-store/dialogs-snapshot'
import { useDialogMapping } from './messenger-store/use-dialog-mapping'
import { registerMatrixListeners } from './messenger-store/use-matrix-listeners'
import { useReadMarkers } from './messenger-store/use-read-markers'
import { useMeshRoutes } from './messenger-store/use-mesh-routes'
import { appToast } from '@/b-components/app-toast'
import { requireAuth } from '@/composables/use-auth-gate'
import { isOfflineNow } from '@/helpers/api/offline'

export const useMessengerStore = defineStore('messenger', () => {
  const authStore = useAuthStore()
  const uiStore = useMessengerUiStore()
  const profileCache = useMessengerProfileCache()
  const chatStore = useMessengerChatStore()
  // Каналы — посты авторов, которых читают в мессенджере; в списке рядом с чатами.
  const channels = useMessengerChannelsStore()
  const privacy = useMessengerPrivacyStore()
  // Фильтр входящих: чьи чаты спрятаны, не звенят и не входят в счётчик.
  const screen = useMessengerScreenStore()
  // Личные списки видео и аудио живут там же — в данных аккаунта Matrix.
  const mediaLibrary = useMediaLibraryStore()
  // Mesh-диалоги (переписка через радио, src/mesh) идут в общем списке с
  // комнатами Matrix; их id начинаются с `mesh:`.
  const meshChat = useMeshChatStore()
  const meshRoutes = useMeshRoutes({ uiStore, meshChat })
  // Переписка, сохранённая на устройстве: сервер стирает её через три месяца.
  const archive = useMessengerArchiveStore()
  const archiveSync = useArchiveSync({
    archive,
    mapEvent: (event) => chatStore.mapEventToMessage(event as MatrixEvent),
    enrich: (room, list) => {
      const me = matrixService.getClient()?.getUserId()
      if (me) chatStore.enrichMessagesWithReactions(room as never, list, me)
    },
    info: (chatId) => {
      const dialog = uiStore.dialogs.find((d) => d.id === chatId)
      return dialog
        ? { name: dialog.partner.name, avatar: dialog.partner.avatar, group: !!dialog.group }
        : null
    },
    canRun: () =>
      (uiStore.syncState === 'PREPARED' || uiStore.syncState === 'SYNCING') &&
      !!chatStore.pcryptoService,
  })
  // Включили сохранение (весь мессенджер или чат) — догрузить то, что сервер ещё хранит.
  watch(
    () => archive.prefs,
    () => archiveSync.scheduleAll(),
    { deep: true }
  )

  // Writable refs из uiStore — нужны для внешних присваиваний
  // (store.isOpen = false, store.isFullScreen = true, store.activeChatId = null).
  const uiRefs = storeToRefs(uiStore)

  // Маппинг комнаты в диалог и подписки на Matrix — в messenger-store/*.
  const ctx: MessengerStoreContext = { uiStore, chatStore, profileCache }
  const { mapRoomToDialog, refreshUnreadCounts } = useDialogMapping(ctx)

  // --- Загрузка диалогов ---

  /** Первый синк прошёл: getRooms() знает все комнаты. */
  const isSyncReady = (): boolean =>
    uiStore.syncState === 'PREPARED' || uiStore.syncState === 'SYNCING'

  /** Сколько «Начать чат» ждёт первого ответа сервера, прежде чем решить, что чата нет. */
  const FIRST_SYNC_WAIT = 15_000

  /**
   * Дождаться первого синка с сервера. Сразу после запуска клиент ещё не знает
   * о комнатах, а 'PREPARED' приходит уже из кэша, где нет приглашений,
   * пришедших позже, — и «Начать чат» показывал карточку собеседника вместо
   * существующей переписки. 'SYNCING' — ответ сервера: первый запрос после
   * кэша идёт без ожидания, это доли секунды. Без связи или при ошибке входа
   * ждать нечего; вход, который ещё идёт (его мог начать openMessenger), —
   * ждём.
   */
  const waitForFirstSync = (requireLive = false): Promise<void> => {
    const run = session
    const settled = () => {
      if (run !== session) return true
      const client = matrixService.getClient()
      if (!client) return !uiStore.isInitInProgress
      if (uiStore.syncState === 'SYNCING' && client.clientRunning !== false) return true
      // Открыть список можно и из кеша. Для ответа на приглашение нужен
      // свежий состав комнаты, даже если прошлый вход закончился ошибкой.
      return !requireLive && ['ERROR', 'RECONNECTING'].includes(uiStore.syncState)
    }
    if (settled()) return Promise.resolve()
    return new Promise((resolve) => {
      const finish = () => {
        stop()
        clearTimeout(timer)
        resolve()
      }
      const stop = watch(
        () => [uiStore.syncState, uiStore.isInitInProgress],
        () => {
          if (settled()) finish()
        }
      )
      const timer = setTimeout(finish, FIRST_SYNC_WAIT)
    })
  }

  /**
   * На экране список с прошлого запуска (dialogs-snapshot): Matrix ещё входит
   * или синхронизируется. Сменится свежим после первого синка.
   */
  let showingSnapshot = false

  /**
   * Растёт на каждом выходе и смене аккаунта. Вход и загрузка списка, начатые
   * до смены, кончались после неё и писали в список нового аккаунта чаты и
   * непрочитанные прежнего.
   */
  let session = 0

  /**
   * Список с прошлого запуска — пока нет клиента: вход, первый синк и
   * расшифровка последних сообщений занимают секунды, а мессенджер часто
   * открывают сразу после запуска. Заодно свой matrix-id: по нему строка
   * списка ставит «Вы:» перед своим сообщением.
   */
  const showDialogsSnapshot = (address: string) => {
    if (uiStore.dialogs.length > 0) return
    const cached = loadDialogsSnapshot(address)
    if (cached.length === 0) return
    const older = olderDirectInvites(cached)
    uiStore.setDialogs(cached.filter((d) => !older.has(d.id)))
    showingSnapshot = true
    if (chatStore.currentUser.id === 'me') {
      const hex = matrixService.addressToHex(address).toLowerCase()
      chatStore.currentUser.id = `@${hex}:${resolveMatrixHost()}`
    }
  }

  /** Запомнить список до следующего запуска — только полный, после синка. */
  const persistDialogs = (
    address: string | null = authStore.address,
    dialogs: Dialog[] = uiStore.dialogs
  ) => {
    if (!address || address !== authStore.address) return
    if (showingSnapshot || !isSyncReady()) return
    saveDialogsSnapshot(address, dialogs)
  }

  /**
   * Дебаунсированный вызов silent-перезагрузки диалогов.
   * Используется на инкрементальных событиях (Room.timeline) — во время initial sync
   * matrix может реплеить много событий подряд, без дебаунса это даёт квадратичное
   * поведение (loadDialogs зовётся N раз, каждый перекодирует N последних сообщений).
   */
  let scheduleLoadDialogsTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleLoadDialogs = (delayMs = 300) => {
    if (scheduleLoadDialogsTimer) clearTimeout(scheduleLoadDialogsTimer)
    scheduleLoadDialogsTimer = setTimeout(() => {
      scheduleLoadDialogsTimer = null
      loadDialogs(true)
    }, delayMs)
  }

  /**
   * Чаты, которые удалили: пока сервер не ответил, они ещё среди комнат, а
   * список мог начать собираться до удаления. Без этого перезагрузка списка
   * возвращала удалённый чат, и открыть его было нельзя. `done` — сервер
   * ответил: снова попасть в список чат может, только если вас вернули.
   */
  const removedChats = new Map<string, { done: boolean }>()

  /**
   * Список собирается секунды (профили, расшифровка последних сообщений), и
   * загрузки идут внахлёст: начатая раньше могла закончиться позже и вернуть
   * прежние строки — уже прочитанное снова становилось непрочитанным, принятое
   * приглашение — приглашением.
   */
  let loadSeq = 0
  let shownSeq = 0

  const loadDialogs = async (silent = false) => {
    const seq = ++loadSeq
    // До первого синка getRooms() отдаёт пустоту или часть комнат: такой список
    // не затирает список с прошлого запуска и не сохраняется вместо него.
    const complete = isSyncReady()
    if (showingSnapshot && !complete) return
    // Адрес — на момент начала: аккаунт могли сменить, пока шла загрузка.
    const address = authStore.address
    const run = session
    if (!silent) uiStore.isLoading = true
    try {
      const rooms = matrixService.getRooms()
      for (const room of rooms) {
        if (removedChats.get(room.roomId)?.done) removedChats.delete(room.roomId)
      }
      const partnerAddresses = rooms
        .map((room) => getPartnerMatrixId(room))
        .map((id: string | null) => (id ? getAddressFromMatrixId(id) : null))
        .filter((a: string | null): a is string => Boolean(a))
      if (partnerAddresses.length > 0)
        await profileCache.fetchProfiles([...new Set(partnerAddresses)] as string[])

      // Последние сообщения берём из кэша расшифровок, а не расшифровываем
      // заново: без этого первый список после запуска расшифровывал по
      // сообщению на каждую комнату. Таймаут — на случай зависшего IndexedDB.
      if (rooms.length > 0) {
        chatStore.ensurePcryptoInitialized()
        await Promise.race([
          chatStore.hydrateDecryptedCache(),
          new Promise((resolve) => setTimeout(resolve, DECRYPTED_CACHE_WAIT_TIMEOUT)),
        ])
      }

      let dialogsList = await Promise.all(rooms.map(mapRoomToDialog))
      const client = matrixService.getClient()
      if (client?.getSyncState?.() === 'SYNCING' && dialogsList.some((d) => d.invite))
        await resolveInviteTimes(client, dialogsList)
      if (run !== session || seq < shownSeq) return
      shownSeq = seq
      // После ожиданий: удалить могли, пока список собирался.
      dialogsList = dialogsList.filter((d) => !removedChats.has(d.id))

      // Сохраняем имя/аватар если из Matrix пришло «Empty Room»
      const prevDialogs = uiStore.dialogs
      dialogsList = dialogsList.map((d) => {
        const prev = prevDialogs.find((p) => p.id === d.id)
        if (!prev?.partner) return d
        const n = d.partner?.name?.trim()
        if (
          (!n || n === 'Empty Room' || n === 'Unknown') &&
          (prev.partner.name || prev.partner.avatar)
        ) {
          return {
            ...d,
            partner: {
              ...d.partner,
              name: prev.partner.name || d.partner?.name,
              avatar: prev.partner.avatar ?? d.partner?.avatar,
            },
          }
        }
        return d
      })

      const older = olderDirectInvites(dialogsList)
      dialogsList = dialogsList.filter((d) => !older.has(d.id))
      if (client?.getSyncState?.() === 'SYNCING') {
        for (const [roomId, latest] of older) {
          void declineOlderDirectInvite(client, roomId, latest).catch(() => {
            // Следующая загрузка списка после восстановления связи повторит отказ.
          })
        }
      }

      // Сохраняем активный диалог если его ещё нет в списке
      const activeId = uiStore.activeChatId
      let keptActiveId: string | null = null
      if (activeId && !dialogsList.some((d) => d.id === activeId)) {
        const existing = uiStore.dialogs.find((d) => d.id === activeId)
        if (older.has(activeId) || (complete && existing?.invite)) uiStore.setActiveChatId(null)
        else if (existing) {
          dialogsList = [existing, ...dialogsList]
          keptActiveId = activeId
        }
      }

      uiStore.setDialogs(
        dialogsList.sort((a, b) => {
          const tsA = a.lastMessage?.timestamp ?? a.createdAt ?? 0
          const tsB = b.lastMessage?.timestamp ?? b.createdAt ?? 0
          return tsB - tsA
        })
      )
      // Числа сняты в начале сборки: за это время чат могли прочитать.
      refreshUnreadCounts()
      if (complete) {
        showingSnapshot = false
        // Открытый чат, которого нет среди комнат, остаётся только на экране: в
        // список следующего запуска попадают комнаты, известные серверу.
        persistDialogs(
          address,
          uiStore.dialogs.filter((d) => d.id !== keptActiveId)
        )
      }
    } catch (e) {
      log.error('Ошибка загрузки диалогов:', e)
    } finally {
      if (run === session) {
        if (!silent) uiStore.isLoading = false
        if (uiStore.syncState === 'PREPARED' || uiStore.syncState === 'SYNCING')
          uiStore.dialogsLoadedOnce = true
      }
    }
  }

  // --- Синхронизация текущего пользователя ---

  const syncCurrentUser = async () => {
    const client = matrixService.getClient()
    const myMatrixId = client?.getUserId()
    if (myMatrixId) chatStore.currentUser.id = myMatrixId
    const address = authStore.address
    if (!address) return
    await profileCache.fetchProfiles([address])
    const profile = profileCache.userProfiles[address]
    if (profile?.name) chatStore.currentUser.name = profile.name
    if (profile?.i) {
      const avatar = resolveImageUrl(profile.i)
      if (avatar) chatStore.currentUser.avatar = avatar
    }
  }

  // --- Отметка «прочитано» ---

  const readMarkers = useReadMarkers(ctx)
  const { markRoomRead } = readMarkers

  // Чат снова на экране: открыли или развернули мессенджер, вернули вкладку
  // или окно приложения. Собеседник увидит «✓✓» на том, что пришло, пока
  // чат был скрыт.
  const markActiveChatRead = () => {
    const id = uiStore.activeChatId
    if (id) void markRoomRead(id)
  }
  watch(() => [uiStore.isOpen, uiStore.isFullScreen, uiStore.activeChatId], markActiveChatRead)

  // Первый синк: забрать список каналов с сервера, отдать свои изменения.
  watch(
    () => uiStore.syncState,
    (state) => {
      if (state !== 'PREPARED') return
      channels.syncWithServer()
      mediaLibrary.syncWithServer()
      privacy.syncWithServer()
    }
  )
  if (typeof document !== 'undefined') {
    const onVisibility = () => {
      if (!document.hidden) markActiveChatRead()
    }
    document.addEventListener('visibilitychange', onVisibility)
    onScopeDispose(() => document.removeEventListener('visibilitychange', onVisibility))
  }
  // Вернулись в приложение: синк, упавший, пока оно было свёрнуто (система
  // отрезала сеть), ждал бы паузы повтора — пусть идёт сразу. На Android
  // visibilitychange приходит на секунды позже, поэтому — по общему сигналу.
  onScopeDispose(onAppForeground(() => void matrixService.getClient()?.retryImmediately?.()))
  // Сеть вернулась (или Bastyon снова отвечает — «сеть есть, интернета нет»):
  // SDK проверяет связь раз в 5–10 с — пусть синк идёт сразу.
  onScopeDispose(onNetworkBack(() => void matrixService.getClient()?.retryImmediately?.()))

  // --- Инициализация Matrix ---

  /**
   * Подписки на события Matrix регистрируются ОДИН раз на клиента. Раньше при
   * каждой неудачной попытке логина `registerMatrixListeners` добавлял новый
   * комплект в очередь matrixService, и после успешного входа каждое событие
   * обрабатывалось по разу на попытку: двойной звук, двойной read-marker (S37).
   */
  let listenersRegistered = false

  /**
   * Вход при запуске мог не пройти: сеть ещё не поднялась, Tor не успел,
   * сервер моргнул. Раньше следующая попытка была только при открытии
   * мессенджера, и пользователь ждал вход, синк и загрузку диалогов. Теперь
   * повторяем в фоне с растущей паузой и сразу, как вернулась сеть.
   */
  let loginRetryTimer: ReturnType<typeof setTimeout> | null = null
  let loginRetryDelay = LOGIN_RETRY_MIN_DELAY
  let stopRetryOnNetworkBack: (() => void) | null = null

  const retryLoginNow = () => {
    cancelLoginRetry()
    void initMatrix()
  }

  /**
   * Сервер отверг токен (M_UNKNOWN_TOKEN): SDK остановил синк насовсем, и
   * мессенджер висел с «Ошибкой синхронизации» до перезапуска. Заводим клиента
   * заново — новый вход ключами, как при запуске. Не чаще раза в минуту: если
   * сервер отвергает и свежий токен, по кругу не ходим.
   */
  let lastTokenRecovery = 0
  const recoverFromRejectedToken = () => {
    if (Date.now() - lastTokenRecovery < 60_000) return
    lastTokenRecovery = Date.now()
    const run = session
    const rejected = matrixService.getClient()
    // Не внутри обработчика события синка: SDK ещё заканчивает остановку.
    setTimeout(() => {
      if (run !== session || rejected !== matrixService.getClient()) return
      // stop() снимает подписки — initMatrix зарегистрирует их заново.
      matrixService.stop()
      listenersRegistered = false
      // Токен бывает отвергнут первым же синком, пока первый вход ещё не
      // закончился, — тогда initMatrix вышел бы сразу («уже идёт»).
      const relogin = () => {
        if (run !== session || matrixService.getClient()) return
        if (uiStore.isInitInProgress) setTimeout(relogin, 500)
        else void initMatrix()
      }
      relogin()
    }, 0)
  }

  /** «Повторить» в баннере ошибки: синк — сейчас, а не через минуту ожидания. */
  const retrySync = () => {
    const client = matrixService.getClient()
    if (!client) {
      retryLoginNow()
    } else if (client.clientRunning === false) {
      lastTokenRecovery = 0
      recoverFromRejectedToken()
    } else {
      client.retryImmediately?.()
    }
  }

  const cancelLoginRetry = () => {
    window.removeEventListener('online', retryLoginNow)
    if (loginRetryTimer) clearTimeout(loginRetryTimer)
    loginRetryTimer = null
    loginRetryDelay = LOGIN_RETRY_MIN_DELAY
    stopRetryOnNetworkBack?.()
    stopRetryOnNetworkBack = null
  }

  const scheduleLoginRetry = () => {
    if (loginRetryTimer) return
    // Пауза дорастает до 5 мин: связь вернулась — не ждём её.
    stopRetryOnNetworkBack ??= onNetworkBack(retryLoginNow)
    loginRetryTimer = setTimeout(() => {
      loginRetryTimer = null
      void initMatrix()
    }, loginRetryDelay)
    loginRetryDelay = Math.min(loginRetryDelay * 2, LOGIN_RETRY_MAX_DELAY)
  }

  const initMatrix = async () => {
    if (!authStore.isUserAuthenticated || !authStore.address || !authStore.keyPair) return
    // Каналы с прошлого запуска — сразу; серверная копия подтянется после синка.
    channels.attach(authStore.address)
    mediaLibrary.attach(authStore.address)
    // «В сети» решается до входа: от этого зависит уже первый синк.
    privacy.attach(authStore.address)
    void archive.attach(authStore.address, authStore.keyPair.privateKey)
    // Неотправленное с прошлого запуска — обратно в ленты, с «Повторить».
    void chatStore.attachOutbox(authStore.address, authStore.keyPair.privateKey)
    // Переписка через радио не зависит от Matrix: без интернета она нужнее всего.
    void meshChat.ensureLoaded()
    void useReticulumStore().autostart()
    if (uiStore.isInitInProgress) return
    uiStore.isInitInProgress = true
    const run = session
    if (!matrixService.getClient()) showDialogsSnapshot(authStore.address)

    // Был ли клиент уже инициализирован к моменту входа в эту функцию.
    // Если нет — после login синк ещё бежит в фоне, и грузить диалоги сразу нет смысла:
    // во-первых, getRooms() может вернуть пустоту/частично, во-вторых, обработчик 'PREPARED'
    // сам вызовет loadDialogs (см. ниже). Иначе UI «ступенями» обновляется по мере подгрузки.
    const wasClientAlreadyInitialized = !!matrixService.getClient()

    try {
      if (!matrixService.getClient()) {
        uiStore.isLoading = true
        try {
          // Подписка на события (Room.timeline / sync) — до login, matrixService
          // копит подписки до создания клиента. Ровно один раз (S37).
          if (!listenersRegistered) {
            registerMatrixListeners(ctx, {
              loadDialogs,
              scheduleLoadDialogs,
              markRoomRead,
              refreshUnreadCounts,
              flushReadMarkers: readMarkers.flush,
              onTokenRejected: recoverFromRejectedToken,
              silences: screen.silences,
              archive: {
                noteRoom: archiveSync.noteRoom,
                remove: (roomId, ids) => void archive.remove(roomId, ids),
                removeAuthored: (roomId, ids, sender, at) => {
                  const privileged = canRedactOthers(matrixService.getRoom(roomId), sender)
                  void archive.removeAuthored(roomId, ids, sender, privileged).then((removed) => {
                    for (const id of removed) {
                      markDeleted(chatStore.messages[roomId], id, { by: sender, at })
                    }
                  })
                },
                scheduleWalk: archiveSync.scheduleWalk,
                scheduleAll: archiveSync.scheduleAll,
                kick: archiveSync.kick,
              },
            })
            // Список каналов поменяли на другом устройстве.
            matrixService.on(
              'accountData',
              (event: { getType?: () => string; getContent?: () => unknown }) => {
                const type = event?.getType?.()
                if (type === CHANNELS_ACCOUNT_DATA) channels.applyRemote(event.getContent?.())
                // Личные списки видео и аудио поменяли на другом устройстве.
                else if (type === MEDIA_LIBRARY_ACCOUNT_DATA)
                  mediaLibrary.applyRemote(event.getContent?.())
                // Приватность поменяли на другом устройстве.
                else if (type === CHAT_PRIVACY_ACCOUNT_DATA)
                  privacy.applyRemote(event.getContent?.())
              }
            )
            listenersRegistered = true
          }

          // Без сети вход только упадёт и повторится по таймеру: ждём её возврата.
          if (isOfflineNow()) {
            uiStore.syncState = 'ERROR'
            uiStore.setSyncError(() => t('common.offline'))
            uiStore.dialogsLoadedOnce = true
            window.addEventListener('online', retryLoginNow, { once: true })
            return
          }
          uiStore.syncErrorDetail = null
          const success = await matrixService.login(
            authStore.address,
            authStore.keyPair,
            undefined,
            (detail) => {
              if (run === session) uiStore.syncErrorDetail = detail
            }
          )
          // Пока шёл вход, аккаунт сменили: этот вход уже чужой.
          if (run !== session) return
          if (!success) {
            // startClient мог упасть уже после установки клиента в сервис.
            // Без сброса следующая попытка сочтет его работающим.
            if (matrixService.getClient()) {
              matrixService.stop({ revoke: true })
              listenersRegistered = false
            }
            throw new Error('Matrix login failed')
          }
          cancelLoginRetry()
          uiStore.syncError = null
          await syncCurrentUser()
        } catch {
          if (run !== session) return
          log.error('Ошибка инициализации Matrix:', uiStore.syncErrorDetail ?? 'init')
          // Провал логина был виден только в консоли — пользователь смотрел на
          // вечную «Загрузку диалогов» (S37).
          uiStore.syncState = 'ERROR'
          uiStore.setSyncError(() => t('appMsg.messenger.loginFailed'))
          uiStore.dialogsLoadedOnce = true
          if (!matrixService.getClient()) scheduleLoginRetry()
        } finally {
          if (run === session) uiStore.isLoading = false
        }
      }

      if (run !== session) return
      await syncCurrentUser()
      chatStore.ensurePcryptoInitialized()
      // Для свежей сессии (client только что создан) — ждём 'PREPARED', он сам поднимет диалоги.
      // Для уже инициализированного клиента (повторное открытие мессенджера) — грузим сразу:
      // sync прошёл ранее, повторного 'PREPARED' не будет.
      if (
        wasClientAlreadyInitialized &&
        uiStore.dialogs.length === 0 &&
        matrixService.getClient()
      ) {
        await loadDialogs()
      }
    } finally {
      if (run === session) uiStore.isInitInProgress = false
    }
  }

  // Приглашение видно из сохраненного списка даже после неудачного входа.
  // Не запускаем второй логин параллельно с первым и не ждем фонового таймера.
  const ensureLiveClient = async () => {
    if (isOfflineNow()) return null
    const run = session
    if (!uiStore.isInitInProgress) {
      const client = matrixService.getClient()
      if (!client || client.clientRunning === false || uiStore.syncState !== 'SYNCING') retrySync()
    }
    await waitForFirstSync(true)
    const client = matrixService.getClient()
    if (
      run !== session ||
      !client ||
      client.clientRunning === false ||
      uiStore.syncState !== 'SYNCING' ||
      isOfflineNow()
    )
      return null
    return client
  }

  // --- Открытие/переключение ---

  const openChat = async (chatId: string, reviewInvite = false) => {
    // Канал — лента автора с ноды, Matrix тут ни при чём.
    if (isChannelChatId(chatId)) {
      uiStore.switchToChat(chatId)
      return
    }
    if (isMeshDialogId(chatId)) {
      uiStore.switchToChat(chatId)
      await meshChat.openDialog(chatId)
      return
    }
    uiStore.switchToChat(chatId)
    uiStore.markDialogRead(chatId)
    // mesh-маршрут собеседника: его LXMF — в этой же ленте.
    void meshRoutes.openRouted(chatId)

    await chatStore.loadMessages(chatId, reviewInvite)
    // Read-marker уходит, только если чат действительно на экране (V30).
    await markRoomRead(chatId)
  }

  const toggleMessenger = async () => {
    if (uiStore.isOpen) {
      // Сворачивание — через closeWidget: иначе свёрнутое окно продолжает
      // держать активный чат и слать read-markers (V30).
      uiStore.closeWidget()
      return
    }
    uiStore.isOpen = true
    if (uiStore.isOpen) {
      const needDialogs = uiStore.dialogs.length === 0
      if (needDialogs) uiStore.isLoading = true
      try {
        const wasClientInitialized = !!matrixService.getClient()
        if (!wasClientInitialized) await initMatrix()
        // Свежий клиент → дальнейшую подгрузку сделает обработчик 'PREPARED' внутри initMatrix.
        if (needDialogs && wasClientInitialized) await loadDialogs()
      } finally {
        if (needDialogs) uiStore.isLoading = false
      }
    }
  }

  const openMessenger = async () => {
    if (!uiStore.isOpen) {
      await toggleMessenger()
      return
    }
    const needDialogs = uiStore.dialogs.length === 0
    if (needDialogs) uiStore.isLoading = true
    try {
      const wasClientInitialized = !!matrixService.getClient()
      if (!wasClientInitialized) await initMatrix()
      if (needDialogs && wasClientInitialized) await loadDialogs()
    } finally {
      if (needDialogs) uiStore.isLoading = false
    }
  }

  /**
   * Адреса, для которых прямо сейчас создаётся комната. Без этого два быстрых
   * клика по «Начать чат» создавали ДВЕ комнаты с одним собеседником (S40).
   */
  const startingChats = new Map<string, Promise<string | null>>()

  const startChatWithAddress = async (address: string): Promise<string | null> => {
    if (!address || !authStore.isUserAuthenticated) return null
    const inFlight = startingChats.get(address)
    if (inFlight) return inFlight
    const owner = session
    const run = startChatWithAddressInner(address)
      .then((id) => {
        if (owner !== session) return null
        if (!id) appToast.error({ message: t('messenger.chatNotReady') })
        return id
      })
      .catch((error: unknown) => {
        appToast.error({
          message: t(
            isNotInRoomError(error) ? 'messenger.chatAccessDenied' : 'messenger.startChatFailed'
          ),
        })
        return null
      })
      .finally(() => {
        if (owner === session) startingChats.delete(address)
      })
    startingChats.set(address, run)
    return run
  }

  const partnerMatrixId = (address: string): string =>
    `@${matrixService.addressToHex(address).toLowerCase()}:${resolveMatrixHost()}`

  const startChatWithAddressInner = async (address: string): Promise<string | null> => {
    const run = session
    uiStore.lastTargetAddress = address
    try {
      await profileCache.fetchProfiles([address])
    } catch {
      /* ignore */
    }
    if (run !== session) return null
    await openMessenger()
    if (run !== session || (!matrixService.getClient() && !uiStore.isInitInProgress)) return null
    const client = await ensureLiveClient()
    if (run !== session || !client || client !== matrixService.getClient()) return null

    const partnerId = partnerMatrixId(address)

    let roomId = findExistingRoomByAddress(address)
    if (!roomId) {
      roomId = await matrixService.createDirectRoom(partnerId)
      if (run !== session || client !== matrixService.getClient()) return null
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
    const run = session
    try {
      await profileCache.fetchProfiles([address])
    } catch {
      /* ниже скажем, что ключей нет */
    }
    if (run !== session) return false
    // Без ключей собеседника сообщение не зашифровать — комната осталась бы пустой.
    if (!partnerHasKeys(address)) {
      // Профиль не пришёл — о ключах ничего не известно, это не «не опубликовал».
      const message = profileCache.isUnresolved(address)
        ? t('appMsg.messenger.recipientKeysUnavailable')
        : t('appMsg.messenger.recipientNoKeys')
      appToast.error({ message })
      return false
    }
    const roomId = await startChatWithAddress(address)
    if (run !== session || !roomId) return false
    // Шифровать можно, когда синк принёс комнату с обоими участниками. Без
    // собеседника в комнате сообщение ушло бы групповым, ключом для одного
    // себя, и собеседник его не расшифровал бы. Не дождались — текст остаётся
    // в поле, повтор найдёт уже созданную комнату.
    await matrixService.joinIfInvited(roomId)
    const partnerInRoom = await MatrixService.waitForMember(
      () => matrixService.getRoom(roomId),
      partnerMatrixId(address)
    )
    if (run !== session) return false
    if (!partnerInRoom) {
      appToast.error({ message: t('messenger.chatNotReady') })
      return false
    }
    switchToChatAndLoad(roomId)
    await sendMessage(roomId, text)
    return true
  }

  /** Открыть канал автора в мессенджере (из профиля, из тоста «Открыть»). */
  const openChannel = async (address: string): Promise<void> => {
    if (!address || !authStore.isUserAuthenticated) return
    await openMessenger()
    uiStore.switchToChat(channelChatId(address))
  }

  const switchToChatAndLoad = (roomId: string): void => {
    uiStore.switchToChat(roomId)
    uiStore.markDialogRead(roomId)
    Promise.resolve().then(async () => {
      await chatStore.loadMessages(roomId)
      await loadDialogs(true)
      await markRoomRead(roomId)
    })
  }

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
    if (preloadedProfile?.address === address) profileCache.userProfiles[address] = preloadedProfile
    try {
      await profileCache.fetchProfiles([address])
    } catch {
      /* ignore */
    }
    await openMessenger()
    await initMatrix()
    await waitForFirstSync()
    const existingRoomId = findExistingRoomByAddress(address, true)
    if (existingRoomId) {
      switchToChatAndLoad(existingRoomId)
      return
    }
    uiStore.showInvite(address)
  }

  const deleteDialog = (chatId: string) => {
    if (isMeshDialogId(chatId)) {
      if (uiStore.activeChatId === chatId) uiStore.setActiveChatId(null)
      void meshChat.deleteDialog(chatId)
      return
    }
    const removal = { done: false }
    removedChats.set(chatId, removal)
    const removedMessages = chatStore.messages[chatId] ? [...chatStore.messages[chatId]] : null
    const wasActive = uiStore.activeChatId === chatId

    if (wasActive) uiStore.setActiveChatId(null)
    const { dialog: removedDialog, index: removedIndex } = uiStore.removeDialog(chatId)
    delete chatStore.messages[chatId]

    matrixService
      .leaveAndForgetRoom(chatId)
      .then(() => {
        removal.done = true
      })
      // Иначе удалённый чат мелькнёт в списке при следующем запуске.
      .then(() => persistDialogs())
      // Удалили чат — и его копию на устройстве.
      .then(() => archive.removeChat(chatId))
      .catch((e) => {
        log.error('Ошибка удаления, восстанавливаем:', e)
        removedChats.delete(chatId)
        if (removedDialog) uiStore.restoreDialog(removedDialog, removedIndex)
        if (removedMessages) chatStore.messages[chatId] = removedMessages
        if (wasActive) uiStore.setActiveChatId(chatId)
        appToast.error({
          message: t(
            removedDialog?.invite ? 'messenger.invite.declineFailed' : 'messenger.deleteChatFailed'
          ),
        })
      })
  }

  const acceptInvite = async (chatId: string): Promise<void> => {
    const run = session
    const client = await ensureLiveClient()
    if (run !== session) return
    if (!client || client !== matrixService.getClient()) throw new Error('Invite sync unavailable')
    const membership = matrixService.getRoom(chatId)?.getMyMembership?.()
    if (membership === 'invite') {
      const joined = await matrixService.acceptInvite(chatId)
      if (run !== session) return
      if (client !== matrixService.getClient() || !joined) throw new Error('Invite sync timed out')
    } else {
      // На другом устройстве уже вступили или приглашение отозвано.
      await loadDialogs(true)
      if (run !== session || membership !== 'join') return
    }
    // При вступлении из кеша перехода invite -> join в событиях SDK может не быть.
    if (
      uiStore.activeChatId === chatId &&
      !uiStore.isMessagesLoading &&
      (membership === 'join' || chatStore.history[chatId]?.invitedBy)
    ) {
      await chatStore.loadMessages(chatId)
    }
  }

  const declineInvite = async (chatId: string): Promise<void> => {
    const run = session
    const client = await ensureLiveClient()
    if (run !== session) return
    if (!client || client !== matrixService.getClient()) {
      appToast.error({ message: t('messenger.invite.declineFailed') })
      return
    }
    if (matrixService.getRoom(chatId)?.getMyMembership?.() !== 'invite') {
      await loadDialogs(true)
      return
    }
    deleteDialog(chatId)
  }

  /**
   * «Без звука» для чата: правило уведомлений на сервере, общее с прежним
   * клиентом и другими устройствами. В списке меняется сразу; сервер не
   * принял — возвращаем как было.
   */
  const setDialogMuted = async (chatId: string, muted: boolean): Promise<void> => {
    if (isMeshDialogId(chatId)) return
    const was = !!uiStore.dialogs.find((d) => d.id === chatId)?.muted
    if (was === muted) return
    uiStore.setDialogMuted(chatId, muted)
    try {
      await matrixService.setRoomMuted(chatId, muted)
      persistDialogs()
    } catch (e) {
      log.error('Не удалось изменить уведомления чата:', e)
      uiStore.setDialogMuted(chatId, was)
      appToast.error({ message: t('messenger.notifyToggleFailed') })
    }
  }

  /**
   * Закрепить чат сверху списка или открепить: метка комнаты на сервере, общая
   * для устройств аккаунта (lib/chat-pins). В списке меняется сразу; сервер не
   * принял — возвращаем как было.
   */
  const setDialogPinned = async (chatId: string, pinned: boolean): Promise<void> => {
    if (isMeshDialogId(chatId)) return
    const dialog = uiStore.dialogs.find((d) => d.id === chatId)
    if (!dialog || dialog.invite) return
    const was = dialog.pinned
    if ((was !== undefined) === pinned) return
    const order = pinned ? nextPinOrder(uiStore.dialogs) : undefined
    uiStore.setDialogPinned(chatId, order)
    try {
      await matrixService.setRoomPinned(chatId, order ?? null)
      persistDialogs()
    } catch (e) {
      log.error('Не удалось закрепить чат:', e)
      uiStore.setDialogPinned(chatId, was)
      appToast.error({
        message: t(pinned ? 'messenger.pinFailed' : 'messenger.unpinFailed'),
      })
    }
  }

  /**
   * @param opts.purge — стереть с диска sync-state и кэш расшифровок текущего
   *   юзера (signOut / удаление аккаунта, V15/Р6). При смене аккаунта — false:
   *   кэши per-user и пригодятся при возврате.
   */
  const logout = (opts: { purge?: boolean } = {}) => {
    // auth-store к этому моменту уже обнулил address — берём id из matrix-клиента.
    const userId = matrixService.getClient()?.getUserId() || undefined
    session++
    lastTokenRecovery = 0
    // Серверную сессию отзываем всегда (N21): следующий вход всё равно делает
    // новый login, а без отзыва на homeserver'е копятся device'ы с токенами.
    // Остановка синхронная (initMatrix сразу после должен увидеть «клиента нет»),
    // отзыв — в фоне.
    matrixService.stop({ revoke: true })
    // stop() чистит очередь подписок — при следующем входе регистрируем заново.
    listenersRegistered = false
    readMarkers.reset()
    cancelLoginRetry()
    showingSnapshot = false
    startingChats.clear()
    removedChats.clear()
    uiStore.reset()
    chatStore.reset()
    profileCache.reset()
    channels.reset()
    mediaLibrary.reset()
    privacy.reset()
    // Копия переписки остаётся на устройстве: она зашифрована ключом аккаунта
    // и снова откроется при входе в него. Стирается с удалением аккаунта.
    archiveSync.stop()
    archive.reset()
    // Радио отключается, переписка аккаунта уходит из памяти; при выходе —
    // и с диска, как расшифровки Matrix.
    void useMeshConnectionStore().reset()
    void useMeshtasticConnectionStore().reset()
    void useReticulumStore().reset()
    meshChat.reset({ purge: opts.purge })
    useMeshRoutesStore().reset()
    if (opts.purge && userId) {
      matrixService.purgeLocalData({ userId }).catch((e: unknown) => {
        console.warn('[MessengerStore] purgeLocalData failed:', e)
      })
    }
  }

  /** Стереть локальные данные мессенджера удалённого (не текущего) аккаунта. */
  const purgeAccountData = async (address: string): Promise<void> => {
    await Promise.all([
      matrixService.purgeLocalData({ address }),
      meshChat.purgeAccount(address),
      chatArchiveAPI.removeAccount(address),
      settingsAPI.remove(`${ARCHIVE_PREFS_KEY}:${address}`),
    ])
  }

  // Обновление диалогов при обновлении профилей
  // Вместо deep watch на весь объект — следим за количеством ключей (новые профили)
  let profileUpdateTimeout: ReturnType<typeof setTimeout> | null = null
  watch(
    () => Object.keys(profileCache.userProfiles).length,
    () => {
      if (profileUpdateTimeout) clearTimeout(profileUpdateTimeout)
      profileUpdateTimeout = setTimeout(() => loadDialogs(true), PROFILE_UPDATE_DEBOUNCE)
    }
  )

  // Computed для обратной совместимости
  const activeMessages = computed(() => {
    const id = uiStore.activeChatId
    if (!id) return []
    if (isMeshDialogId(id)) return meshChat.messengerMessages(id)
    // С mesh-маршрутом — вместе с перепиской через Reticulum.
    return meshRoutes.messagesOf(id, chatStore.messages[id] || [])
  })

  /**
   * Весь список: комнаты Matrix и mesh-диалоги, свежие сверху. mesh-диалог
   * собеседника с маршрутом не отдельно — он в его диалоге Bastyon.
   */
  const allDialogs = computed(() =>
    meshRoutes.dialogsOf(uiStore.dialogs, meshChat.messengerDialogs)
  )

  /**
   * Сколько чатов с непрочитанным: число на кнопке мессенджера, в шапке и на
   * значке приложения. Считаем чаты, а не сообщения в них: два человека
   * написали по 2 и 3 сообщения — 2, как в Telegram; число сообщений — у
   * самого чата. Считаем ровно строки списка, иначе число расходится с тем,
   * что в нём видно: диалог Bastyon с mesh-маршрутом — одна строка, а в число
   * входил дважды. Спрятанное фильтром входящих — на кнопке «Скрытые», чаты
   * без звука в число не входят. Приглашение — как новое сообщение.
   */
  const unreadChats = computed<number>(
    () =>
      allDialogs.value.filter((d) => d.unreadCount > 0 && !d.muted && !screen.hiddenIds.has(d.id))
        .length
  )

  /** Отказ mesh-отправки — тостом: в чате Bastyon ошибки рисуются иначе. */
  function meshSendFailed(result: Awaited<ReturnType<typeof meshChat.send>>): void {
    if (!result.ok) appToast.error({ message: t(`mesh.chat.errors.${result.error}`) })
  }

  const sendMessage = async (chatId: string, text: string): Promise<void> => {
    if (isMeshDialogId(chatId)) {
      await meshChat.send(chatId, text)
      return
    }
    // Сервер чатов недоступен (или выбран Reticulum), а маршрут есть.
    const viaMesh = await meshRoutes.sendRoute(chatId)
    if (viaMesh) {
      meshSendFailed(await meshChat.send(viaMesh, text))
      return
    }
    await chatStore.sendMessage(chatId, text)
  }

  const retryMessage = async (chatId: string, messageId: string): Promise<void> => {
    if (isMeshDialogId(chatId)) {
      await meshChat.retry(chatId, messageId)
      return
    }
    // Не ушедшее в Matrix — через Reticulum, если сейчас туда.
    const failed = chatStore.messages[chatId]?.find((m) => m.id === messageId)
    const viaMesh = failed?.text ? await meshRoutes.sendRoute(chatId) : null
    if (failed?.text && viaMesh) {
      const result = await meshChat.send(viaMesh, failed.text)
      meshSendFailed(result)
      if (result.ok) {
        chatStore.messages[chatId] = chatStore.messages[chatId]!.filter((m) => m.id !== messageId)
      }
      return
    }
    await chatStore.retryMessage(chatId, messageId)
  }

  /**
   * Свои записи связки — собеседнику в чат Bastyon: Reticulum, если узел
   * запущен, и радио MeshCore и Meshtastic, если подключены.
   */
  async function shareMeshBinding(chatId: string): Promise<'sent' | 'no_node' | 'failed'> {
    const routes = useMeshRoutesStore()
    const bindings = await routes.ownBindings()
    if (bindings.length === 0) return 'no_node'
    const address = bindings
      .map((b) =>
        b.net === 'lxmf'
          ? `Reticulum lxmf@${b.dest}`
          : b.net === 'meshcore'
            ? `MeshCore ${b.dest.slice(0, 12)}`
            : `Meshtastic !${b.dest}`
      )
      .join(', ')
    const body = t('mesh.share.text', { address })
    try {
      // Записи — в зашифрованном теле (JSON), сервер их не видит.
      await chatStore.sendTextContent(chatId, JSON.stringify({ body, bastyonMesh: bindings }))
    } catch (e) {
      log.warn('mesh binding not sent', e)
      return 'failed'
    }
    const partner = allDialogs.value.find((d) => d.id === chatId)?.partner.id
    const contact = partner ? getAddressFromMatrixId(partner) : null
    if (contact) routes.markShared(contact)
    return 'sent'
  }

  // Значок «догружается» в шапке списка и открытого чата (lib/messenger-activity).
  const listActivity = computed(() =>
    listActivityOf({
      authenticated: authStore.isUserAuthenticated,
      syncError: uiStore.shownSyncError,
      syncState: uiStore.syncState,
      dialogsLoading: uiStore.isLoading,
    })
  )
  const chatActivity = computed(() =>
    chatActivityOf(
      listActivity.value,
      (uiStore.isMessagesLoading && !meshRoutes.offlineRouted(uiStore.activeChatId)) ||
        chatStore.isLoadingMore
    )
  )

  return {
    // UI (делегируем в uiStore)
    isOpen: uiRefs.isOpen,
    isFullScreen: uiRefs.isFullScreen,
    activeChatId: uiRefs.activeChatId,
    dialogs: allDialogs,
    messages: chatStore.messages,
    activeMessages,
    /** Что известно об истории открытого чата (lib/chat-history). */
    activeHistory: computed(() =>
      uiStore.activeChatId ? (chatStore.history[uiStore.activeChatId] ?? null) : null
    ),
    // ВАЖНО: та же проблема, что и с pcryptoService — `activeDialog` initial value
    // (нет активного чата) = null. Голый null ломает storeToRefs.
    activeDialog: computed(
      () =>
        uiStore.activeDialog ?? allDialogs.value.find((d) => d.id === uiStore.activeChatId) ?? null
    ),
    // Живая ссылка: chatStore.reset() при каждом входе в аккаунт подменяет
    // объект, и снятая при создании стора копия навсегда оставалась с id 'me' —
    // свои сообщения рисовались чужими, без «Вы:» и без удаления.
    currentUser: computed(() => chatStore.currentUser),
    lastTargetAddress: computed(() => uiStore.lastTargetAddress),
    inviteViewActive: computed(() => uiStore.inviteViewActive),
    isSyncStarted: computed(() => uiStore.isSyncStarted),
    isLoading: computed(() => uiStore.isLoading),
    // Без связи с сервером история Matrix не придёт — у чата с mesh-маршрутом
    // сразу лента LXMF, без ожидания.
    isMessagesLoading: computed(
      () => uiStore.isMessagesLoading && !meshRoutes.offlineRouted(uiStore.activeChatId)
    ),
    /** Что догружается — значок в шапке списка чатов. */
    listActivity,
    /** То же для шапки открытого чата: ещё и его сообщения. */
    chatActivity,
    activeMeshRoute: meshRoutes.active,
    toggleMeshRoute: meshRoutes.toggleForced,
    shareMeshBinding,
    dialogsLoadedOnce: computed(() => uiStore.dialogsLoadedOnce),
    /**
     * Загрузка вместо списка — только пока показать нечего, даже списка с
     * прошлого запуска. Каналам сервер чатов не нужен — они видны сразу.
     */
    isDialogsLoading: computed(
      () =>
        uiStore.dialogs.length === 0 &&
        meshChat.dialogs.length === 0 &&
        channels.addresses.length === 0 &&
        (!uiStore.dialogsLoadedOnce || uiStore.isLoading)
    ),
    /**
     * Переписки сервера чатов ещё не пришли, а список уже не пуст — в нём
     * каналы или mesh. Без строки загрузки такой список выглядел готовым:
     * «загрузился только канал, переписок нет».
     */
    isChatsLoading: computed(
      () =>
        uiStore.dialogs.length === 0 &&
        !uiStore.shownSyncError &&
        (!uiStore.dialogsLoadedOnce || uiStore.isLoading)
    ),
    syncState: computed(() => uiStore.syncState),
    chatFilter: computed(() => uiStore.chatFilter),
    groupInfoChatId: computed(() => uiStore.groupInfoChatId),
    /** Ошибка синка, когда она уже не мимолётная (SYNC_ERROR_GRACE_MS): красная полоса. */
    syncError: computed(() => uiStore.shownSyncError),
    syncErrorDetail: computed(() => uiStore.syncErrorDetail),
    userProfiles: computed(() => profileCache.userProfiles),
    // ВАЖНО: `pcryptoService` инициализируется как `ref(null)`, поэтому при auto-unwrap
    // через Pinia это даёт `null`. Если выставить значение напрямую (`pcryptoService:
    // chatStore.pcryptoService`), оно попадёт в store как голый `null` — и `storeToRefs`
    // упадёт на `null.effect`. Обёртка `computed` делает поле reactive-ссылкой, безопасной
    // для storeToRefs.
    pcryptoService: computed(() => chatStore.pcryptoService),
    // Обязательно computed: голое число storeToRefs(messengerStore) не превратит в
    // ref, и шапка падала бы при появлении иконки мессенджера после входа.
    totalUnreadCount: unreadChats,

    // Методы
    loadDialogs,
    async exportHistory(id: string, since: number, until: number, check: () => void) {
      if (isMeshDialogId(id)) return meshChat.exportMessages(id)
      return meshRoutes.exportRouted(id, await chatStore.exportHistory(id, since, until, check))
    },
    attachmentBlob: chatStore.attachmentBlob,
    loadMessages: chatStore.loadMessages,
    loadMoreMessages: chatStore.loadMoreMessages,
    openChat,
    openChannel,
    toggleMessenger,
    openMessenger,
    /** Свернуть виджет: сбрасывает активный чат вместе с видимостью (V30). */
    closeWidget: uiStore.closeWidget,
    closeFullScreen: uiStore.closeFullScreen,
    /** Виден ли чат на экране (для read-markers/звука/уведомлений). */
    isChatOnScreen: uiStore.isChatOnScreen,
    sendMessage,
    retryMessage,
    discardMessage: (chatId: string, messageId: string): Promise<void> =>
      chatStore.discardMessage(chatId, messageId),
    replyToMessage: chatStore.replyToMessage,
    deleteMessage: chatStore.deleteMessage,
    sendReaction: chatStore.sendReaction,
    sendAudio: chatStore.sendAudio,
    stageImage: chatStore.stageImage,
    sendImage: chatStore.sendImage,
    sendVideo: chatStore.sendVideo,
    sendFile: chatStore.sendFile,
    sendPkoin: chatStore.sendPkoin,
    sendPkoinMessage: chatStore.sendPkoinMessage,
    getDirectPartnerAddress: chatStore.getDirectPartnerAddress,
    fetchAndDecryptMedia: chatStore.fetchAndDecryptMedia,
    initMatrix,
    retrySync,
    deleteDialog,
    acceptInvite,
    declineInvite,
    /** Можно удалять у всех и чужие сообщения: уровень прав в комнате (lib/redaction-rights). */
    canDeleteOthers: (chatId: string): boolean =>
      canRedactOthers(matrixService.getRoom(chatId), matrixService.getClient()?.getUserId() ?? ''),
    setDialogMuted,
    setDialogPinned,
    setChatFilter: uiStore.setChatFilter,
    toggleChatKind: uiStore.toggleChatKind,
    openGroupInfo: uiStore.openGroupInfo,
    closeGroupInfo: uiStore.closeGroupInfo,
    logout,
    purgeAccountData,
    fetchProfiles: profileCache.fetchProfiles,
    decryptAudioData: chatStore.decryptAudioData,
    decryptVoiceWaveform: chatStore.decryptVoiceWaveform,
    startChatWithAddress,
    sendToNewChat,
    switchToChatAndLoad,
    openInviteWithAddress,
    clearInviteTarget: uiStore.clearInviteTarget,
  }
})
