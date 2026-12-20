import * as sdk from 'matrix-js-sdk'
import { matrixFailure, type MatrixFailure } from '../lib/sync-error'
import { MATRIX_LOGIN_TIMEOUT } from '../lib/matrix-timeouts'

import type { KeyPair } from '@/blockchain/types/keys'
import { matrixFetch } from '@/helpers/api/request'
import { addressToHex, hexToAddress } from './matrix-service/address-codec'
import { setUserIgnored } from './matrix-service/ignored-users'
import { resolveMxcHttpUrl } from './matrix-service/mxc-resolver'
import { normalizeLoginAddress, performMatrixLogin } from './matrix-service/auth'
import {
  getDefaultMatrixBaseUrl,
  createIndexedDbStore,
  startIndexedDbStore,
} from './matrix-service/transport'
import { runKeepAlive } from './matrix-service/keepalive'
import { syncJournal } from './matrix-service/sync-journal'
import { createSyncWatchdog } from './matrix-service/sync-watchdog'
import { isAppHidden } from '@/helpers/common/app-foreground'
import { isOfflineNow } from '@/helpers/api/offline'
import {
  uploadContent as uploadContentImpl,
  sendAudio as sendAudioImpl,
  sendImage as sendImageImpl,
  sendVideo as sendVideoImpl,
  sendFile as sendFileImpl,
  type SendAudioData,
  type SendImageData,
  type SendVideoData,
  type SendFileData,
} from './matrix-service/media-sender'
import {
  sendMessage as sendMessageImpl,
  redactEvent as redactEventImpl,
  sendStateEvent as sendStateEventImpl,
  sendEncryptedTextMessage as sendEncryptedTextMessageImpl,
  sendEncryptedDirectMessage as sendEncryptedDirectMessageImpl,
  sendReaction as sendReactionImpl,
} from './matrix-service/messaging'
import {
  departedDirectPeer,
  tetatetid,
  getMatrixId,
  isTetatetchat,
  resolveMatrixHost,
  type RoomLike,
} from '../helpers'
import { ARCHIVE_REDACT_EVENT } from '../lib/archive-redact'
import { RECORDING_EVENT, RECORDING_MAX_RECIPIENTS } from '../lib/chat-privacy'
import { logger } from '@/services/logger'
import type { MatrixClient, MatrixEventContent } from './matrix-service/types'
import type { MatrixClient as SdkMatrixClient, ICreateClientOpts } from 'matrix-js-sdk'
import { Preset, PushRuleActionName, Visibility } from 'matrix-js-sdk'
import { MENTIONS_TAG, type NotificationMode } from '../lib/group-notifications'
import { PIN_TAG } from '../lib/chat-pins'
import { isNotInRoomError } from '../lib/invite-error'
import { isNotFoundError } from '../lib/archive-merge'

const log = logger.scope('[matrix]')

export class MatrixService {
  private detachCalls?: () => void
  private client: SdkMatrixClient | null = null
  // In development we use Vite proxy (relative); in production — URL из servers.json (matrix.pocketnet.app)
  private baseUrl: string = getDefaultMatrixBaseUrl()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- event-bus прокидывает произвольные аргументы matrix-событий (room, event, state…); потребители подписываются с конкретными сигнатурами, поэтому листенер обязан быть bivariant `any[]`
  private eventQueue: Array<{ event: string; listener: (...args: any[]) => void }> = []
  private keepAliveTimer: ReturnType<typeof setInterval> | null = null
  private keepAliveIntervalMs = 60000
  /** Зависший синк — перезапуск (sync-watchdog); путь синка — в журнал для поддержки. */
  private syncWatchdog = createSyncWatchdog({
    journal: syncJournal,
    client: () => this.client,
    hidden: isAppHidden,
    offline: isOfflineNow,
  })
  private store: InstanceType<typeof sdk.IndexedDBStore> | null = null
  /**
   * Растёт на каждом stop(). Вход, начатый до смены аккаунта, заканчивался уже
   * после неё и ставил клиента прежнего аккаунта: новый видел его чаты и
   * непрочитанные. Такой вход сверяется с номером и клиента не ставит.
   */
  private session = 0
  /**
   * Сообщать ли серверу, что вы в сети («Настройки» → «Чаты» → «Приватность»).
   * Задаётся до входа: от него зависит уже первый запрос синка.
   */
  private presenceVisible = false

  public configure(baseUrl: string) {
    this.baseUrl = baseUrl
  }

  public getBaseUrl() {
    return this.baseUrl
  }

  /** Pocketnet address → hex. Реализация — `matrix-service/address-codec`. */
  public addressToHex(str: string): string {
    return addressToHex(str)
  }

  /** Hex → Pocketnet address. Реализация — `matrix-service/address-codec`. */
  public hexToAddress(hex: string): string {
    return hexToAddress(hex)
  }

  /** `true` — клиент поставлен; `false` — пока поднималось хранилище, был stop(). */
  public async init(
    userId?: string,
    accessToken?: string,
    deviceId?: string,
    session = this.session
  ): Promise<boolean> {
    if (this.client) return true

    const opts: ICreateClientOpts = {
      baseUrl: this.baseUrl,
      timelineSupport: true,
    }

    if (userId && accessToken) {
      opts.userId = userId
      opts.accessToken = accessToken
      if (deviceId) opts.deviceId = deviceId
    }

    // Все запросы Matrix (в т.ч. /filter) через matrixFetch — в Tauri обход CORS.
    // Запросы синка — ещё и в журнал (sync-journal).
    opts.fetchFn = syncJournal.wrapFetch((input: RequestInfo | URL, init?: RequestInit) =>
      matrixFetch(input, init)
    )

    // IndexedDBStore: matrix-js-sdk сохраняет sync-state на диск, и при
    // последующих запусках `getRooms()` сразу возвращает все комнаты из кэша, без
    // полного initial sync с сервера. Это самый дешёвый и крупный буст к скорости
    // первого отображения списка диалогов. Поднимается после передачи клиенту.
    let store = userId ? createIndexedDbStore(userId) : null
    let client = sdk.createClient(store ? { ...opts, store } : opts)
    if (store && !(await startIndexedDbStore(store))) {
      store = null
      client = sdk.createClient(opts)
    }
    // Attach the policy before startClient can process its first live invite.
    let attachCalls: (() => () => void) | undefined
    if (accessToken && client.callEventHandler) {
      client.acceptCallInvite = () => false
      const { getActivePinia } = await import('pinia')
      const pinia = getActivePinia()
      if (pinia) {
        const { useAudioCallStore } = await import('../store/audio-call-store')
        attachCalls = () => useAudioCallStore(pinia).bind(client)
      }
    }
    if (session !== this.session || this.client) {
      // Хранилище прежнего аккаунта: закрываем, данные на диске остаются.
      void store?.destroy().catch(() => {})
      return false
    }
    this.store = store
    this.client = client
    this.detachCalls = attachCalls?.()

    // Re-attach listeners. Событие — динамическая строка из нашего fluent-API `on()`,
    // приводим к типу события SDK (а не к any).
    this.eventQueue.forEach(({ event, listener }) => {
      client.on(event as Parameters<SdkMatrixClient['on']>[0], listener)
    })

    // Состояния синка — в журнал. Сторож оборвал зависший запрос — SDK ушёл в
    // RECONNECTING (обрыв /sync) или ERROR (обрыв push rules или фильтра до
    // первого /sync): повторяем сразу, без его паузы на проверку связи.
    client.on(sdk.ClientEvent.Sync, (state: string, prev: string | null) => {
      syncJournal.noteState(state, prev)
      const waiting = state === 'RECONNECTING' || state === 'ERROR'
      if (waiting && this.syncWatchdog.recovering()) client.retryImmediately()
    })

    if (accessToken) {
      syncJournal.noteStart(!!store)
      // «В сети» по умолчанию не объявляем — как и прежний чат Bastyon: синк
      // идёт с set_presence=offline. Включили в настройках — синк сам держит
      // «в сети», пока приложение открыто.
      await this.client.startClient({
        initialSyncLimit: 1,
        disablePresence: !this.presenceVisible,
      })
      this.startKeepAlive()
      this.syncWatchdog.start()
    }
    return true
  }

  public async login(
    address: string,
    passwordOrKeyPair?: string | KeyPair,
    loginToken?: string,
    onFailure?: (failure: MatrixFailure) => void
  ) {
    const session = this.session
    let stage: 'login' | 'init' = 'login'
    try {
      // Сторож синхронизации включается только после входа. Пока ответа нет,
      // SDK должен прервать запрос, чтобы стор мог предложить повтор.
      const loginOpts: ICreateClientOpts = {
        baseUrl: this.baseUrl,
        localTimeoutMs: MATRIX_LOGIN_TIMEOUT,
      }
      loginOpts.fetchFn = (input: RequestInfo | URL, init?: RequestInit) => matrixFetch(input, init)

      const tempClient = sdk.createClient(loginOpts)

      const normalizedAddress = normalizeLoginAddress(address)

      let password = ''
      let keyPair: KeyPair | null = null
      if (typeof passwordOrKeyPair === 'string') {
        password = passwordOrKeyPair
      } else if (
        passwordOrKeyPair &&
        typeof passwordOrKeyPair === 'object' &&
        'privateKey' in passwordOrKeyPair
      ) {
        keyPair = passwordOrKeyPair
      }

      const userHex = this.addressToHex(normalizedAddress).toLowerCase()

      const response = await performMatrixLogin(tempClient, {
        userHex,
        password,
        keyPair,
        loginToken,
        onFailure,
      })

      if (session !== this.session) {
        // Пока шёл вход, аккаунт сменили или вышли. Сессию на сервере
        // отзываем, иначе на нём копятся устройства с токенами.
        if (response?.access_token) void MatrixService.revokeSession(tempClient)
        return false
      }

      if (response && response.access_token) {
        if (this.client) {
          this.detachCalls?.()
          this.detachCalls = undefined
          this.client.stopClient()
          this.client = null
        }

        stage = 'init'
        return await this.init(response.user_id, response.access_token, response.device_id, session)
      }

      return false
    } catch (e) {
      onFailure?.(matrixFailure(stage, e))
      return false
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- см. eventQueue: листенер event-bus принимает произвольные сигнатуры matrix-событий
  public on(event: string, listener: (...args: any[]) => void) {
    // Один и тот же листенер не подписываем дважды: при неудачном логине
    // клиента ещё нет, очередь копилась, и после удачного входа каждое
    // событие обрабатывалось по разу на каждую попытку — двойной звук и
    // двойной read-marker (S37).
    const already = this.eventQueue.some((q) => q.event === event && q.listener === listener)
    if (already) return

    this.eventQueue.push({ event, listener })

    if (this.client) {
      this.client.on(event as Parameters<SdkMatrixClient['on']>[0], listener)
    }
  }

  /**
   * Сообщать ли, что вы в сети. До входа — запоминаем для первого синка. У
   * работающего клиента параметр синка задан при старте и копируется внутрь,
   * поэтому меняем его у синка напрямую и сразу ставим статус запросом —
   * иначе собеседник увидит перемену только после перезапуска.
   */
  public async setPresenceVisible(visible: boolean): Promise<void> {
    if (this.presenceVisible === visible) return
    this.presenceVisible = visible
    const client = this.client
    if (!client) return
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- syncApi закрыт в типах SDK; без него переключение ждало бы перезапуска синка
    const syncOpts = (client as any).syncApi?.opts as { disablePresence?: boolean } | undefined
    if (syncOpts) syncOpts.disablePresence = !visible
    const presence = visible ? sdk.SetPresence.Online : sdk.SetPresence.Offline
    try {
      await client.setSyncPresence(presence)
      await client.setPresence({ presence })
    } catch (e) {
      // Сервер мог отключить присутствие — для чата это не ошибка.
      log.debug('setPresence failed', e)
    }
  }

  /**
   * Присутствие собеседника, если сервер его прислал: `null` — ничего не
   * известно (не делится, сервер без присутствия, прежний клиент Bastyon).
   */
  public getUserPresence(userId: string): { online: boolean; lastActiveAt: number | null } | null {
    const user = this.client?.getUser?.(userId)
    if (!user || !user.lastPresenceTs) return null
    const online = user.presence === 'online' || user.currentlyActive === true
    const lastActiveAt = user.lastActiveAgo ? user.lastPresenceTs - user.lastActiveAgo : null
    return { online, lastActiveAt }
  }

  /**
   * «Записывает голосовое»: to-device сообщение всем участникам комнаты,
   * кроме себя (на все их устройства). В историю чата оно не попадает.
   */
  public async sendRecording(roomId: string, recording: boolean): Promise<void> {
    const client = this.client
    const myId = client?.getUserId?.()
    const room = client?.getRoom?.(roomId)
    if (!client || !myId || !room) return
    const others = room
      .getJoinedMembers()
      .map((m) => m.userId)
      .filter((id) => id !== myId)
    if (!others.length || others.length > RECORDING_MAX_RECIPIENTS) return
    const content = { room_id: roomId, recording }
    const map = new Map(others.map((id) => [id, new Map([['*', content]])]))
    try {
      await client.sendToDevice(RECORDING_EVENT, map)
    } catch (e) {
      log.debug('sendRecording failed', e)
    }
  }

  /**
   * Отправляет typing-нотификацию в комнату. `timeout` для isTyping=true — окно,
   * в течение которого индикатор активен у собеседника (сбрасываем досрочно при отправке).
   */
  public async sendTyping(roomId: string, isTyping: boolean, timeout = 4000): Promise<void> {
    if (!this.client || !roomId) return
    try {
      await this.client.sendTyping(roomId, isTyping, isTyping ? timeout : 0)
    } catch (e) {
      // Typing — не критично; не шумим в UI.
      console.debug('[matrix] sendTyping failed', e)
    }
  }

  public startKeepAlive(intervalMs: number = this.keepAliveIntervalMs) {
    if (this.keepAliveTimer || !this.client) return

    this.keepAliveTimer = setInterval(() => {
      runKeepAlive(this.client)
    }, intervalMs)

    runKeepAlive(this.client)
  }

  public stopKeepAlive() {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer)
      this.keepAliveTimer = null
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- клиент matrix потребляется duck-typing'ом в десятке мест сторов (paginateEventTimeline/setRoomReadMarkers/mxcUrlToHttp/...); строгий SDK-тип потянул бы рефактор всех потребителей и здесь вне границ задачи
  public getClient(): any {
    return this.client
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- результат Room потребляется duck-typing'ом в десятке мест сторов (room.timeline/currentState/...); строгий matrix `Room` потянул бы рефактор всех потребителей и здесь вне границ задачи
  public getRooms(): any[] {
    if (!this.client) return []
    // Комнату, из которой вышли, SDK держит до перезапуска: синк приносит её в
    // разделе `leave` и заводит заново даже после forget. Не фильтровать —
    // удалённый чат возвращается в список, а открыть его нельзя.
    return this.client.getRooms().filter((room) => {
      const membership = room.getMyMembership?.()
      return membership !== 'leave' && membership !== 'ban'
    })
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- см. getRooms: Room потребляется duck-typing'ом, строгий тип вне границ задачи
  public getRoom(roomId: string): any {
    if (!this.client) return null
    return this.client.getRoom(roomId)
  }

  /**
   * Вступает в комнату, если у текущего пользователя по ней висит приглашение
   * (membership === 'invite'). Без join'а Matrix запрещает отправку
   * (M_FORBIDDEN: «not in room») — частый кейс, когда чат создал собеседник, а
   * нас лишь пригласили. Идемпотентно: для уже joined-комнат ничего не делает.
   */
  public async joinIfInvited(roomId: string): Promise<void> {
    if (!this.client || !roomId) return
    try {
      const room = this.client.getRoom?.(roomId)
      const membership = room?.getMyMembership?.()
      if (membership !== 'invite') return
      await this.acceptInvite(roomId)
    } catch (e) {
      console.warn('[matrix] joinIfInvited failed:', e)
    }
  }

  /**
   * Принять приглашение: вступить и дождаться, пока синк это отметит.
   * Ошибку сервера бросает (пригласивший вышел, приглашение отозвано);
   * false — сервер принял, а синк за 15 с вступление не принёс.
   */
  public async acceptInvite(roomId: string): Promise<boolean> {
    if (!this.client) throw new Error('Client not initialized')
    await this.client.joinRoom(roomId)
    // Историю листать — только когда синк принёс вступление. Иначе события
    // вступления приходят листанием раньше синка, синк потом отбрасывает их
    // как повторы, и комната остаётся с состоянием приглашения: без
    // участников, ролей и ключа группы (первые сообщения не расшифровывались).
    return MatrixService.waitForJoin(() => this.client?.getRoom?.(roomId))
  }

  /** Ждёт, пока синк отметит вступление в комнату; не дождался — идём дальше. */
  static async waitForJoin(
    getRoom: () => { getMyMembership?: () => string } | null | undefined,
    timeoutMs = 15_000,
    stepMs = 100
  ): Promise<boolean> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (getRoom()?.getMyMembership?.() === 'join') return true
      await new Promise((resolve) => setTimeout(resolve, stepMs))
    }
    return false
  }

  /**
   * Ждёт, пока синк принесёт в комнату и наше вступление, и собеседника
   * (приглашён или вступил); не дождался — false.
   */
  static async waitForMember(
    getRoom: () =>
      | (RoomLike & {
          getMyMembership?: () => string
          getInvitedAndJoinedMemberCount: () => number
          getMember?: (userId: string) => { membership?: string } | null
        })
      | null
      | undefined,
    userId: string,
    timeoutMs = 15_000,
    stepMs = 100
  ): Promise<boolean> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const room = getRoom()
      const membership = room?.getMember?.(userId)?.membership
      if (
        room?.getMyMembership?.() === 'join' &&
        (membership === 'invite' || membership === 'join') &&
        room.getInvitedAndJoinedMemberCount() === 2 &&
        isTetatetchat(room)
      )
        return true
      await new Promise((resolve) => setTimeout(resolve, stepMs))
    }
    return false
  }

  /** По явному выбору отправителя возвращает приглашение в ту же личную комнату. */
  public async reinviteDirectPeer(roomId: string, peer: string): Promise<boolean> {
    const client = this.client
    const room = client?.getRoom(roomId)
    if (!client || room?.getMyMembership() !== 'join') return false
    if (departedDirectPeer(room, client.getUserId()) !== peer) return false
    await client.invite(roomId, peer)
    return MatrixService.waitForMember(
      () => (client === this.client ? client.getRoom(roomId) : null),
      peer
    )
  }

  /**
   * Создаёт личный чат (запрос _matrix/client/v3/createRoom), как в старом bastyon-chat.
   * Комната появляется в списке чатов после синка; в store добавляется оптимистичный диалог сразу.
   * id отдаётся, когда синк принёс приглашение собеседника (или через 15 с без него).
   */
  public async createDirectRoom(inviteeId: string): Promise<string | null> {
    if (!this.client) throw new Error('Client not initialized')

    const client = this.client
    const myUserId = client.getUserId() || ''
    // Алиас комнаты = tetatetid(я, собеседник), как в bastyon-chat
    // (`application/index.js`: `room_alias_name: commonAliasName`). Без него
    // комната не проходила ни наш `isTetatetchat` (текст уходил групповым
    // протоколом, кнопка PKOIN пропадала), ни поиск legacy-клиента — тот
    // создавал ВТОРУЮ комнату с тем же собеседником (S42).
    const tid = tetatetid(getMatrixId(myUserId), getMatrixId(inviteeId))

    let roomId: string
    try {
      const res = await client.createRoom({
        invite: [inviteeId],
        is_direct: true,
        preset: Preset.TrustedPrivateChat,
        visibility: Visibility.Private,
        ...(tid ? { room_alias_name: tid, name: `#${tid}` } : {}),
      })
      roomId = res.room_id || (res as { roomId?: string }).roomId || ''
    } catch (error) {
      if (!tid || (error as { errcode?: string })?.errcode !== 'M_ROOM_IN_USE') throw error
      // Как в прежнем клиенте: при конфликте вступаем по алиасу. Запись в
      // каталоге сама по себе не даёт права отправлять и не запускает sync комнаты.
      const host = client.getDomain() || resolveMatrixHost()
      roomId = (await client.joinRoom(`#${tid}:${host}`)).roomId
    }
    if (!roomId) return null
    const ready = await MatrixService.waitForMember(() => client.getRoom(roomId), inviteeId)
    return ready && client === this.client ? roomId : null
  }

  /**
   * Добавляет/убирает Bastyon-адрес в matrix-ignore (`m.ignored_user_list`).
   * Решение Р3: on-chain блокировка дополнительно глушит сообщения этого
   * человека в чате — раньше это были два несвязанных списка с одинаковой
   * надписью и разным эффектом (S43).
   */
  public async setIgnoredByAddress(address: string, ignored: boolean): Promise<void> {
    if (!this.client || !address) return
    const host = resolveMatrixHost()
    const userId = `@${this.addressToHex(address).toLowerCase()}:${host}`
    await setUserIgnored(this.client, userId, ignored)
  }

  public async sendMessage(
    roomId: string,
    content: string,
    extraContent?: Record<string, unknown>,
    txnId?: string
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendMessageImpl(this.client as MatrixClient, roomId, content, extraContent, txnId)
  }

  /**
   * Redact (удалить) событие — удаление своего сообщения.
   * @param reason — опциональная причина (в content m.room.redaction).
   */
  public async redactEvent(roomId: string, eventId: string, reason?: string) {
    if (!this.client) throw new Error('Client not initialized')
    return redactEventImpl(this.client as MatrixClient, roomId, eventId, reason)
  }

  /**
   * Удалить сообщения из копий переписки на устройствах участников
   * (lib/archive-redact): удаления того, что сервер уже стёр, он собеседнику
   * не отдаёт. В событии только id — содержимого там нет.
   */
  public async sendArchiveRedact(roomId: string, ids: string[]) {
    if (!this.client) throw new Error('Client not initialized')
    const client = this.client as unknown as {
      sendEvent: (
        roomId: string,
        type: string,
        content: Record<string, unknown>
      ) => Promise<unknown>
    }
    return client.sendEvent(roomId, ARCHIVE_REDACT_EVENT, { redacts: ids })
  }

  /**
   * Отправить state-событие (например `m.room.encryption` с общим ключом группы).
   */
  public async sendStateEvent(
    roomId: string,
    type: string,
    content: MatrixEventContent,
    stateKey: string
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendStateEventImpl(this.client as MatrixClient, roomId, type, content, stateKey)
  }

  /**
   * Отправить групповое зашифрованное сообщение.
   * Соответствует формату bastyon-chat: m.room.message с msgtype "m.encrypted",
   * body = hex(AES-CBC ciphertext), hash + block — для поиска state-события общего ключа.
   */
  public async sendEncryptedTextMessage(
    roomId: string,
    payload: { body: string; hash: string; block: number },
    extraContent?: Record<string, unknown>,
    txnId?: string
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendEncryptedTextMessageImpl(
      this.client as MatrixClient,
      roomId,
      payload,
      extraContent,
      txnId
    )
  }

  /**
   * Отправить личное (1:1) зашифрованное текстовое сообщение (E2E).
   * Формат — как forta.chat / bastyon-chat `encryptEvent` для tetatet: m.room.message
   * с msgtype 'm.encrypted', body = Base64(JSON per-user AES-SIV map), block +
   * version на верхнем уровне content (БЕЗ `hash` — это признак группового пути).
   * Приёмный путь (`tryDecrypt`) распознаёт такой body по base64-эвристике и
   * расшифровывает через `pcrypto.decryptEvent`.
   */
  public async sendEncryptedDirectMessage(
    roomId: string,
    payload: { body: string; block: number; version: number },
    extraContent?: Record<string, unknown>,
    txnId?: string
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendEncryptedDirectMessageImpl(
      this.client as MatrixClient,
      roomId,
      payload,
      extraContent,
      txnId
    )
  }

  /**
   * Id транзакции для отправки. Локальная копия события в SDK получает id
   * `~<roomId>:<txnId>` — зная его заранее, своё сообщение в ленте не дублируется.
   */
  public makeTxnId(): string {
    return this.client?.makeTxnId() ?? `m${Date.now()}.${Math.random().toString(36).slice(2)}`
  }

  public async uploadContent(
    file: Blob | File,
    opts?: {
      name?: string
      type?: string
      onProgress?: (loaded: number, total?: number) => void
    }
  ): Promise<string> {
    if (!this.client) throw new Error('Client not initialized')
    return uploadContentImpl(this.client as MatrixClient, file, opts)
  }

  /**
   * Отправить реакцию на сообщение (m.reaction с m.annotation).
   * @param roomId — ID комнаты
   * @param eventId — ID события (сообщения), на которое ставим реакцию
   * @param key — эмодзи или текст реакции (например "👍", "❤️")
   */
  public async sendReaction(roomId: string, eventId: string, key: string) {
    if (!this.client) throw new Error('Client not initialized')
    return sendReactionImpl(this.client as MatrixClient, roomId, eventId, key)
  }

  /** Реализации медиа-отправки вынесены в `matrix-service/media-sender`. */
  public async sendAudio(
    roomId: string,
    data: SendAudioData,
    onProgress?: (loaded: number, total?: number) => void
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendAudioImpl(this.client as MatrixClient, roomId, data, onProgress)
  }

  public async sendImage(
    roomId: string,
    data: SendImageData,
    onProgress?: (loaded: number, total?: number) => void
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendImageImpl(this.client as MatrixClient, roomId, data, onProgress)
  }

  public async sendVideo(
    roomId: string,
    data: SendVideoData,
    onProgress?: (loaded: number, total?: number) => void
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendVideoImpl(this.client as MatrixClient, roomId, data, onProgress)
  }

  public async sendFile(
    roomId: string,
    data: SendFileData,
    onProgress?: (loaded: number, total?: number) => void
  ) {
    if (!this.client) throw new Error('Client not initialized')
    return sendFileImpl(this.client as MatrixClient, roomId, data, onProgress)
  }

  /** Преобразует mxc:// в публичный HTTPS-URL. См. `matrix-service/mxc-resolver`. */
  public mxcToHttp(mxcUrl: string): string | null {
    return resolveMxcHttpUrl(this.client as MatrixClient | null, mxcUrl)
  }

  /**
   * Покинуть комнату (leave) и забыть её (forget).
   * После forget комната удаляется из локального хранилища SDK.
   *
   * Из комнаты уже вышли (на другом устройстве, исключили, удалили раньше) —
   * сервер на leave отвечает отказом, и удалить такой чат было нечем: он
   * возвращался в список. Тогда достаточно забыть. Вышли, а забыть не вышло, —
   * чат всё равно удалён: forget только убирает его из истории на сервере.
   */
  public async leaveAndForgetRoom(roomId: string): Promise<void> {
    const client = this.client
    if (!client) throw new Error('Client not initialized')

    let left = true
    try {
      await client.leave(roomId)
    } catch (e) {
      if (!isNotInRoomError(e)) throw e
      left = false
    }
    try {
      await client.forget(roomId, true)
    } catch (e) {
      if (!left && !isNotFoundError(e)) throw e
      client.store.removeRoom(roomId)
    }
  }

  /**
   * «Без звука»: правило уведомлений комнаты с `dont_notify`, как ставит
   * прежний клиент (id правила — id комнаты). Правила общие для всех
   * устройств аккаунта; до первого синка их нет, и SDK бросает.
   */
  public isRoomMuted(roomId: string): boolean {
    try {
      const rule = this.client?.getRoomPushRule?.('global', roomId)
      return !!rule?.actions?.includes(PushRuleActionName.DontNotify)
    } catch {
      return false
    }
  }

  public async setRoomNotifications(
    roomId: string,
    mode: NotificationMode,
    previous: { muted: boolean; mentionsOnly: boolean }
  ): Promise<void> {
    const client = this.client
    if (!client) throw new Error('Client not initialized')
    const changeTag = (on: boolean) =>
      on ? client.setRoomTag(roomId, MENTIONS_TAG) : client.deleteRoomTag(roomId, MENTIONS_TAG)
    const mentions = mode === 'mentions'
    const mute = mode === 'muted'
    // Снимаем полную тишину только после установки нужного фильтра.
    if (mentions !== previous.mentionsOnly) await changeTag(mentions)
    if (mute === previous.muted) return
    try {
      await client.setRoomMutePushRule('global', roomId, mute)
    } catch (error) {
      if (mentions !== previous.mentionsOnly) await changeTag(previous.mentionsOnly)
      throw error
    }
  }

  /**
   * Закрепить чат сверху списка: метка комнаты `m.favourite` с порядком
   * (lib/chat-pins); `null` — открепить. Метки — личные данные аккаунта,
   * общие для всех его устройств.
   */
  public async setRoomPinned(roomId: string, order: number | null): Promise<void> {
    if (!this.client) throw new Error('Client not initialized')
    if (order === null) await this.client.deleteRoomTag(roomId, PIN_TAG)
    else await this.client.setRoomTag(roomId, PIN_TAG, { order })
  }

  /** Данные аккаунта на сервере (одни на все устройства); undefined — нет клиента или записи. */
  public getAccountData(type: string): unknown {
    try {
      return this.client?.getAccountData?.(type as never)?.getContent()
    } catch {
      return undefined
    }
  }

  public async setAccountData(type: string, content: Record<string, unknown>): Promise<void> {
    if (!this.client) throw new Error('Client not initialized')
    await this.client.setAccountData(type as never, content as never)
  }

  /**
   * Стирает локальные данные мессенджера с диска (V15/Р6): sync-state
   * matrix-js-sdk и кэш расшифрованных сообщений. Для текущего юзера — по id;
   * для удаляемого аккаунта — по hex адреса. Клиент должен быть остановлен.
   */
  public async purgeLocalData(opts: { userId?: string; address?: string }): Promise<void> {
    const userHex = opts.address ? this.addressToHex(opts.address).toLowerCase() : undefined
    const { deleteSyncStores } = await import('./matrix-service/transport')
    const { clearDecryptedForUser, clearDecryptedForUserPrefix } =
      await import('@/db/apis/decrypted-messages-api')
    await Promise.all([
      deleteSyncStores({ userId: opts.userId, userHex }),
      opts.userId ? clearDecryptedForUser(opts.userId) : Promise.resolve(),
      userHex ? clearDecryptedForUserPrefix(`@${userHex}:`) : Promise.resolve(),
    ])
  }

  /**
   * Отзыв серверной сессии (N21): раньше `client.logout()` не вызывался
   * никогда, и каждый запуск оставлял на homeserver'е новый device с вечным
   * токеном. Best-effort с таймаутом на уже остановленном клиенте (HTTP-вызов
   * не требует sync): выход и смена аккаунта его не ждут.
   */
  public static async revokeSession(
    client: { logout?: (stopClient?: boolean) => Promise<unknown> } | null,
    timeoutMs = 4000
  ): Promise<boolean> {
    if (!client || typeof client.logout !== 'function') return false
    try {
      await Promise.race([
        client.logout(false),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('logout timeout')), timeoutMs)
        ),
      ])
      return true
    } catch (e) {
      console.warn('[matrix] logout failed (session left on the server):', e)
      return false
    }
  }

  /** `revoke` — отозвать серверную сессию (в фоне) после локальной остановки. */
  public stop(opts: { revoke?: boolean } = {}) {
    this.session++
    const client = this.client
    if (client) {
      this.detachCalls?.()
      this.detachCalls = undefined
      client.stopClient()
      // Синк, который клиент ещё дочитывает, доигрывается и после остановки: его
      // события попадали бы уже в следующий аккаунт — «синк идёт», пока входа
      // нет, чужие сообщения и счётчики.
      for (const { event, listener } of this.eventQueue) {
        client.removeListener?.(event as Parameters<SdkMatrixClient['on']>[0], listener)
      }
      this.client = null
    }
    if (opts.revoke && client) {
      void MatrixService.revokeSession(
        client as unknown as Parameters<typeof MatrixService.revokeSession>[0]
      )
    }
    if (this.store) {
      try {
        this.store.destroy?.()
      } catch {
        /* ignore */
      }
      this.store = null
    }
    this.stopKeepAlive()
    this.syncWatchdog.stop()
    this.eventQueue = []
  }
}

export const matrixService = new MatrixService()
