import { useMessengerUiStore } from '../store/messenger-ui-store'
import { computed, nextTick, onScopeDispose, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Message } from '../types'
import { useMessengerStore } from '../store'
import { useMessengerArchiveStore } from '../store/messenger-archive-store'
import { useMessengerChatStore } from '../store/messenger-chat-store'
import { appToast } from '@/services/toast/app-toast'
import { formatLongDate } from '@/helpers/common/date-formatter'
import { useRoomSearch } from './use-room-search'
import { useHistorySearch } from './use-history-search'
import { useChatJump } from './use-chat-jump'

export function useRoomNavigation(
  activeRoomId: Ref<string | null>,
  messages: () => Message[],
  enabled: () => boolean,
  reveal: (id: string) => Promise<boolean>
) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const chatStore = useMessengerChatStore()
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })
  const archiveStore = useMessengerArchiveStore()
  let historySearch: ReturnType<typeof useHistorySearch> | null = null
  /** Своё сообщение: Matrix id или «me» у только что отправленного. */
  const isOwn = (m: Message): boolean => m.senderId === 'me' || m.senderId === store.currentUser.id
  const roomSearch = useRoomSearch({
    messages,
    extra: () => historySearch?.found.value ?? [],
    reveal,
    load: (message) =>
      activeRoomId.value
        ? chatStore.revealMessage(
            activeRoomId.value,
            message,
            () =>
              disposed ||
              roomSearch.currentId.value !== message.id ||
              !roomSearch.active.value ||
              activeRoomId.value !== message.chatId
          )
        : Promise.resolve(false),
    fromSender: (m, who) => m.senderId === who || (who === store.currentUser.id && isOwn(m)),
  })
  historySearch = useHistorySearch({
    chatId: () => activeRoomId.value,
    active: () => roomSearch.active.value && enabled(),
    scan: (id) => chatStore.scanHistory(id),
    readArchive: (id) => archiveStore.readChat(id),
  })
  const {
    query: searchQuery,
    tokens: searchTokens,
    active: searchActive,
    hits: searchHits,
    index: searchIndex,
    currentId: searchCurrentId,
    older: searchOlder,
    newer: searchNewer,
    clear: clearSearch,
    sender: searchSender,
  } = roomSearch
  const deep = historySearch

  // --- Переходы: по цитате ответа, к дате (use-chat-jump) ---
  const jump = useChatJump({
    chatId: () => activeRoomId.value,
    messages,
    reveal,
    load: (chatId, target, stop) => chatStore.revealMessage(chatId, target, stop),
    loadDate: (chatId, at, stop) => chatStore.revealDate(chatId, at, stop),
    timeOf: (chatId, id) => chatStore.messageTime(chatId, id),
    missing: (why) =>
      appToast.info({
        message: t(why === 'deleted' ? 'messenger.jump.deleted' : 'messenger.jump.gone'),
      }),
  })
  const { flashId: jumpFlashId, returnTo: jumpReturnTo } = jump
  const ui = useMessengerUiStore()
  // При медленной синхронизации нужное сообщение уже может быть в локальной ленте.
  const waitingForMention = () => {
    const target = ui.mentionJump
    return !!target && store.isMessagesLoading && !messages().some((m) => m.id === target.id)
  }
  watch(
    [() => ui.mentionJump, activeRoomId, waitingForMention, enabled],
    async ([target, room, loading, ready]) => {
      if (!target || target.chatId !== room || loading || !ready) return
      await nextTick()
      if (
        disposed ||
        ui.mentionJump !== target ||
        activeRoomId.value !== room ||
        waitingForMention()
      )
        return
      ui.mentionJump = null
      roomSearch.clear()
      await jump.toMessage(target.id)
    },
    { immediate: true, flush: 'post' }
  )

  function jumpToDate(at: number): void {
    void jump.toDate(at)
  }

  /** День в формате поля даты (YYYY-MM-DD), по местному времени. */
  function dayValue(ms: number): string {
    const d = new Date(ms)
    const pad = (n: number): string => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }
  // Календарь — от создания чата (если известно) до сегодня; пересчёт — при смене чата.
  const dateMax = computed<string>(() => {
    void activeRoomId.value
    return dayValue(Date.now())
  })
  const dateMin = computed<string | undefined>(() => {
    const at = store.activeHistory?.createdAt
    return at ? dayValue(at) : undefined
  })

  /** «3 из 17»; пока история ещё читается — «3 из 17+». */
  const searchCounter = computed<string>(() => {
    const total = searchHits.value.length
    if (!total) {
      return deep.scanning.value ? t('messenger.search.searching') : t('messenger.search.nothing')
    }
    const key = deep.scanning.value ? 'messenger.search.counterMore' : 'messenger.search.counter'
    return t(key, { n: searchIndex.value + 1, total })
  })

  /** Строка под поиском: что с историей глубже ленты и что можно сделать. */
  const searchStatus = computed<{
    text: string
    action?: { label: string; run: () => void }
  } | null>(() => {
    if (roomSearch.opening.value) return { text: t('messenger.search.opening') }
    if (roomSearch.missing.value) return { text: t('messenger.jump.gone') }
    if (deep.failed.value) {
      return {
        text: t('messenger.search.failed'),
        action: { label: t('messenger.search.retry'), run: deep.resume },
      }
    }
    // Остановили — сразу так и пишем, даже если последняя страница ещё в пути.
    if (deep.stopped.value && !deep.done.value) {
      return {
        text: t('messenger.search.stopped'),
        action: { label: t('messenger.search.resume'), run: deep.resume },
      }
    }
    if (deep.scanning.value) {
      const at = deep.reached.value
      return {
        text: at
          ? t('messenger.search.scanningTo', { date: formatLongDate(at) })
          : t('messenger.search.scanning'),
        action: { label: t('messenger.search.stop'), run: deep.stop },
      }
    }
    // Сервер стёр старое, а копии на устройстве нет — дальше искать негде.
    const chatId = activeRoomId.value
    if (deep.done.value && store.activeHistory?.purged && chatId && !archiveStore.hasCopy(chatId)) {
      return { text: t('messenger.search.serverLimit') }
    }
    return null
  })

  /** Строка под поиском: сначала переход (он идёт сейчас), потом поиск в истории. */
  const statusLine = computed<typeof searchStatus.value>(() => {
    const work = jump.work.value
    if (work) {
      return {
        text:
          work.kind === 'date'
            ? t('messenger.jump.toDate', { date: formatLongDate(work.at) })
            : t('messenger.jump.findingOriginal'),
        action: { label: t('messenger.search.stop'), run: jump.stop },
      }
    }
    return searchActive.value ? searchStatus.value : null
  })

  onScopeDispose(jump.reset)
  return {
    roomSearch,
    searchQuery,
    searchTokens,
    searchActive,
    searchHits,
    searchIndex,
    searchCurrentId,
    searchOlder,
    searchNewer,
    clearSearch,
    searchSender,
    jump,
    jumpFlashId,
    jumpReturnTo,
    jumpToDate,
    dateMin,
    dateMax,
    searchCounter,
    statusLine,
  }
}
