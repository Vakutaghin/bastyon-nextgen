// Логика комнат и сообщений мессенджера: загрузка, отправка, пагинация, реакции.
//
// Стор — тонкий композиционный корень: создаёт разделяемое состояние (messages,
// currentUser) и собирает доменные модули из ./messenger-chat-store/*. Публичный
// API сохранён 1-в-1 (потребители — messenger-store и Vue-компоненты — не меняются).
// Граф зависимостей модулей:
//   crypto → { decryption, media-transfer, sending, media-sending }
//   decryption → mapping → { loading, local-echo } (оба также зависят от crypto)

import { defineStore } from 'pinia'
import { reactive, ref, watch } from 'vue'

import { useAuthStore } from '@/blockchain'
import { t } from '@/i18n'

import type { Dialog, Message, User } from '../types'
import { useMessengerUiStore } from './messenger-ui-store'
import { useMessengerProfileCache } from './messenger-profile-cache'
import { useMessengerArchiveStore } from './messenger-archive-store'

import type { ChatContext, MxRoom } from './messenger-chat-store/types'
import { useChatCrypto } from './messenger-chat-store/use-chat-crypto'
import { useMessageDecryption } from './messenger-chat-store/use-message-decryption'
import { useMessageMapping } from './messenger-chat-store/use-message-mapping'
import { useMessageLoading } from './messenger-chat-store/use-message-loading'
import { useMessageSending } from './messenger-chat-store/use-message-sending'
import { useMediaSending } from './messenger-chat-store/use-media-sending'
import { useMediaTransfer } from './messenger-chat-store/use-media-transfer'
import { clearVoiceCache } from '../services/voice-cache'
import { useLocalEcho } from './messenger-chat-store/use-local-echo'
import { useMessageEdits } from './messenger-chat-store/use-message-edits'
import { useRedecrypt } from './messenger-chat-store/use-redecrypt'
import { txnState, txnIdOf } from './messenger-chat-store/txn-state'
import { releaseMediaUrls } from './messenger-chat-store/outbox'
import { createOutbox } from './messenger-chat-store/outbox'

export const useMessengerChatStore = defineStore('messenger-chat', () => {
  // --- Разделяемое состояние и зависимости ---
  const messages = reactive<Record<string, Message[]>>({})
  /** Недописанные сообщения по чатам (ChatRoom). Только в памяти: переписка шифруется. */
  const drafts = reactive<Record<string, string>>({})
  /**
   * Сколько квитанций о прочтении пришло в комнату. Сами квитанции хранит
   * matrix-js-sdk, а по этому счётчику пересчитываются галочки «✓✓»
   * (use-read-receipts).
   */
  const receiptsVersion = reactive<Record<string, number>>({})
  const noteReceipt = (roomId: string) => {
    receiptsVersion[roomId] = (receiptsVersion[roomId] ?? 0) + 1
  }
  const currentUser = ref<User>({
    id: 'me',
    name: t('appMsg.messenger.me'),
    avatar: 'https://via.placeholder.com/150',
  })

  let session = 0
  const ctx: ChatContext = {
    session: () => session,
    messages,
    currentUser,
    authStore: useAuthStore(),
    uiStore: useMessengerUiStore(),
    profileCache: useMessengerProfileCache(),
    archive: useMessengerArchiveStore(),
  }

  // --- Доменные модули (порядок = граф зависимостей) ---
  const chatCrypto = useChatCrypto(ctx)
  const decryption = useMessageDecryption(ctx, chatCrypto)
  const mapping = useMessageMapping(ctx, decryption)
  const loading = useMessageLoading(ctx, chatCrypto, mapping)
  // Неотправленное: вложения для повтора, на устройстве — до следующего запуска.
  const outbox = createOutbox(messages)
  ctx.outbox = outbox
  const sending = useMessageSending(ctx, chatCrypto, outbox)
  const mediaSending = useMediaSending(ctx, chatCrypto, outbox)
  const mediaTransfer = useMediaTransfer(chatCrypto)
  const localEcho = useLocalEcho(ctx, chatCrypto, mapping)
  const redecrypt = useRedecrypt(ctx, mapping)
  const edits = useMessageEdits(ctx, mapping)

  // Копию чата стёрли (настройки, удаление чата) — из ленты уходит то, что было только в ней.
  ctx.archive.onChatRemoved((chatId) => {
    const list = messages[chatId]
    if (list?.some((m) => m.archived)) messages[chatId] = list.filter((m) => !m.archived)
    const state = loading.history[chatId]
    if (state) state.archiveMore = false
  })

  // История, разобранная до готовности шифрования, — сплошные заглушки.
  watch(chatCrypto.pcryptoService, (service) => {
    if (service) redecrypt.retryNow()
  })

  function reconcileDelivery(chatId: string) {
    const list = messages[chatId]
    if (!list) return
    for (const failed of [...list]) {
      if (failed.status !== 'failed') continue
      const txn =
        failed.delivery?.txnId ?? txnIdOf(chatId, failed.id) ?? outbox.payload(failed.id)?.txnId
      if (!txn) continue
      const state = txnState(chatId, txn)
      if (state.kind !== 'delivered') continue
      void outbox.forget(failed.id)
      if (failed.type !== 'text' || list.some((m) => m.id === state.eventId)) {
        releaseMediaUrls(failed)
        list.splice(list.indexOf(failed), 1)
      } else {
        failed.id = state.eventId
        failed.status = 'sent'
      }
    }
  }
  const loadMessages = async (chatId: string, reviewInvite = false) => {
    const run = session
    await loading.loadMessages(chatId, reviewInvite)
    if (run !== session) return
    reconcileDelivery(chatId)
    redecrypt.watchChat(chatId)
  }

  const loadMoreMessages = async (chatId: string) => {
    await loading.loadMoreMessages(chatId)
    redecrypt.watchChat(chatId)
  }

  /** Догрузить ленту до сообщения: найденного поиском глубже неё, процитированного в ответе. */
  const revealMessage = async (
    chatId: string,
    target: { id: string; timestamp?: number },
    stop?: () => boolean
  ): Promise<boolean> => {
    const ok = await loading.revealMessage(chatId, target, stop)
    redecrypt.watchChat(chatId)
    return ok
  }

  /** Переход к дате: догрузить ленту до того, что было раньше `at`. */
  const revealDate = async (chatId: string, at: number, stop?: () => boolean): Promise<boolean> => {
    const ok = await loading.revealDate(chatId, at, stop)
    redecrypt.watchChat(chatId)
    return ok
  }

  /** Повтор неотправленного: вложение — тем же файлом, текст — заново (S35). */
  const retryMessage = async (chatId: string, messageId: string): Promise<void> => {
    const run = session
    if ((await mediaSending.retryMedia(chatId, messageId)) || run !== session) return
    await sending.retryMessage(chatId, messageId)
  }

  /** Полный сброс при логауте. */
  const reset = () => {
    session++
    redecrypt.reset()
    outbox.detach()
    // Blob-URL расшифрованного медиа отзываем: после выхода ссылки на
    // расшифрованные файлы жить не должны (N19).
    mediaTransfer.revokeDecryptedMedia()
    clearVoiceCache()
    Object.keys(messages).forEach((key) => delete messages[key])
    Object.keys(drafts).forEach((key) => delete drafts[key])
    Object.keys(receiptsVersion).forEach((key) => delete receiptsVersion[key])
    loading.reset()
    currentUser.value = {
      id: 'me',
      name: t('appMsg.messenger.me'),
      avatar: 'https://via.placeholder.com/150',
    }
    chatCrypto.resetCrypto()
  }

  return {
    messages,
    /** Что известно об истории чатов (lib/chat-history): начало, чистка сервером, ошибка. */
    history: loading.history,
    /** Листается история выше — для значка в шапке чата. */
    isLoadingMore: loading.isLoadingMore,
    drafts,
    receiptsVersion,
    noteReceipt,
    currentUser,
    pcryptoService: chatCrypto.pcryptoService,
    localMessengerKeys: chatCrypto.localMessengerKeys,
    loadMessages,
    loadMoreMessages,
    /** Поиск по чату: страница истории глубже ленты; сама лента не меняется. */
    exportHistory: loading.exportHistory,
    attachmentBlob: mediaTransfer.attachmentBlob,
    scanHistory: loading.scanHistory,
    revealMessage,
    revealDate,
    /** Когда отправлено сообщение (переход по цитате ответа); null — не узнали. */
    messageTime: loading.messageTime,
    /** Поиск по всем чатам: что уже есть в ленте комнаты на устройстве; лента чата не меняется. */
    recentMessages: loading.recentMessages,
    /** В чате появились заглушки «*** Encrypted Message ***» — повторять расшифровку. */
    watchUndecrypted: redecrypt.watchChat,
    /** Повод расшифровать заглушки сразу: ключ группы пришёл, связь вернулась. */
    retryUndecrypted: redecrypt.retryNow,
    sendMessage: sending.sendMessage,
    retryMessage,
    /** Удалить неотправленное сообщение — только с этого устройства, на сервере его нет. */
    discardMessage: sending.discardMessage,
    /** Неотправленное аккаунта — обратно в ленты (переживает перезапуск). */
    reconcileDelivery,
    attachOutbox: outbox.attach,
    // Throwing-вариант (в отличие от sendMessage, который глотает ошибки) —
    // для вызывающих, которым нужен результат/ошибка (напр. mini-app chat action).
    sendTextContent: sending.sendTextContent,
    editMessage: sending.editMessage,
    replyToMessage: sending.replyToMessage,
    deleteMessage: sending.deleteMessage,
    sendReaction: sending.sendReaction,
    sendAudio: mediaSending.sendAudio,
    stageImage: mediaSending.stageImage,
    sendImage: mediaSending.sendImage,
    sendVideo: mediaSending.sendVideo,
    sendFile: mediaSending.sendFile,
    sendPkoin: sending.sendPkoin,
    sendPkoinMessage: sending.sendPkoinMessage,
    getDirectPartnerAddress: sending.getDirectPartnerAddress,
    fetchAndDecryptMedia: mediaTransfer.fetchAndDecryptMedia,
    decryptAudioData: mediaTransfer.decryptAudioData,
    decryptVoiceWaveform: mediaTransfer.decryptVoiceWaveform,
    mapEventToMessage: mapping.mapEventToMessage,
    /** Правка сообщения, которого в ленте комнаты нет, — для строки списка чатов. */
    mapEditPreview: mapping.mapEditPreview,
    /** Сообщение исправили (Event.replaced) — обновить его в ленте. */
    applyEdit: edits.applyEdit,
    /** Копия своего события получила настоящий id (Room.localEchoUpdated). */
    adoptLocalEcho: localEcho.adoptLocalEcho,
    // будет заполнен из главного стора (mapRoomToDialog там типизирован как (room) => Promise<Dialog>)
    mapRoomToDialog: undefined as undefined | ((room: MxRoom) => Promise<Dialog>),
    enrichMessagesWithReactions: mapping.enrichMessagesWithReactions,
    ensurePcryptoInitialized: chatCrypto.ensurePcryptoInitialized,
    waitForPcrypto: chatCrypto.waitForPcrypto,
    hydrateDecryptedCache: chatCrypto.hydrateDecryptedCache,
    purgeDecryptedCache: chatCrypto.purgeDecryptedCache,
    getMatrixAvatarUrl: chatCrypto.getMatrixAvatarUrl,
    getOrderedMemberIds: chatCrypto.getOrderedMemberIds,
    collectPcryptoUsers: chatCrypto.collectPcryptoUsers,
    getCurrentBlockHeight: chatCrypto.getCurrentBlockHeight,
    reset,
  }
})
