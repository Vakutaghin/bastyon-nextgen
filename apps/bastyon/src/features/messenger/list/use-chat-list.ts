import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
  type Ref,
} from 'vue'
import { useAuthStore } from '@/blockchain'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import { safeDecode } from '@/helpers/content/safe-decode'
import { shortAddress } from '@/services/user-names'
import type { SearchUserResult } from '@/types/rpc-responses/search-users'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { isGroupDialog, type Dialog } from '@/features/messenger/types'
import { readView, saveView, type NetworkFilter } from '@/features/mesh/mesh-view'
import { isMeshDialogId } from '@/mesh/ids'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerChannelsStore } from '@/features/messenger/store/messenger-channels-store'
import { useMessengerScreenStore } from '@/features/messenger/store/messenger-screen-store'
import { useMessengerChatStore } from '@/features/messenger/store/messenger-chat-store'
import { useMessengerArchiveStore } from '@/features/messenger/store/messenger-archive-store'
import { channelAuthor } from '../lib/channel-author'
import { channelChatId } from '@/features/messenger/lib/channels'
import { pinnedFirst } from '@/features/messenger/lib/chat-pins'
import { getAddressFromMatrixId } from '@/features/messenger/helpers'
import { useMessengerUiStore, type ChatKind } from '@/features/messenger/store/messenger-ui-store'
import { useChatSearch, type SearchCandidate } from './use-chat-search'
import { useMessageSearch, type MessageHit } from './use-message-search'
import { useListScrollMemory } from './use-list-scroll-memory'
/** Людей из сети в выдаче сразу — столько, остальные по «Показать всех». */
const PEOPLE_COLLAPSED = 3

export const KIND_CHIPS: Array<{ id: ChatKind; label: string }> = [
  { id: 'direct', label: 'messenger.filterDirect' },
  { id: 'groups', label: 'messenger.filterGroups' },
  { id: 'channels', label: 'messenger.filterChannels' },
]

/** Пока список на экране, строки каналов обновляются раз в несколько минут. */
const CHANNELS_REFRESH_EVERY = 3 * 60_000

interface ListActions {
  persistentSearch?: boolean
  select: (id: string) => void
  person?: (person: SearchUserResult) => void
  message?: (hit: MessageHit) => void
}
export function useChatList(
  props: { dialogs: Dialog[] },
  chatSearchOpen: Ref<boolean>,
  actions: ListActions
) {
  const store = useMessengerStore()
  const channels = useMessengerChannelsStore()
  const screen = useMessengerScreenStore()

  const auth = useAuthStore()
  const networkFilter = ref<NetworkFilter>('all')
  const filters = ['all', 'bastyon', 'mesh'] as const
  watch(
    () => auth.address,
    (owner) => {
      const saved = readView(owner, 'filter')
      networkFilter.value = saved === 'mesh' || saved === 'bastyon' ? saved : 'all'
    },
    { immediate: true, flush: 'sync' }
  )
  function filterNetwork(next: NetworkFilter) {
    networkFilter.value = next
    saveView(auth.address, 'filter', next)
  }
  const meshOnly = computed(() => networkFilter.value === 'mesh')
  const onMesh = (d: Dialog) => isMeshDialogId(d.id) || !!store.hasMeshRoute?.(d)
  const showNetworks = computed(() => networkFilter.value !== 'all' || props.dialogs.some(onMesh))
  const byNetwork = computed(() =>
    networkFilter.value === 'all'
      ? props.dialogs
      : props.dialogs.filter((d) => (meshOnly.value ? onMesh(d) : !isMeshDialogId(d.id)))
  )

  const unreadOnly = computed(() => store.chatFilter.includes('unread'))
  const hasNew = (d: Dialog) => d.unreadCount > 0 || !!d.hasUnread || !!d.unreadMentionId
  const invitesOnly = computed(() => store.chatFilter.includes('invites'))
  const showAll = computed<boolean>(() => store.chatFilter.length === 0)
  const isOn = (kind: ChatKind): boolean => store.chatFilter.includes(kind)
  /** Переписки ещё грузятся, а каналы уже видны: каналам строка не нужна. */
  const chatsLoading = computed<boolean>(
    () =>
      !meshOnly.value &&
      store.isChatsLoading &&
      (showAll.value || unreadOnly.value || invitesOnly.value || isOn('direct') || isOn('groups'))
  )

  interface Row {
    id: string
    time: number
    dialog?: Dialog
    /** Адрес автора канала. */
    channel?: string
  }

  function inKind(d: Dialog): boolean {
    if (invitesOnly.value) return !!d.invite
    if (unreadOnly.value) return !d.invite && hasNew(d)
    return showAll.value || isOn(isGroupDialog(d) ? 'groups' : 'direct')
  }

  /**
   * Спрятанные фильтром входящих: по умолчанию их нет в списке, меню глаза в
   * шапке показывает их вместе со всеми или одни.
   */
  const visibleDialogs = computed<Dialog[]>(() => {
    if (screen.view === 'only') return byNetwork.value.filter((d) => screen.hiddenIds.has(d.id))
    return screen.view === 'all' || screen.hiddenIds.size === 0
      ? byNetwork.value
      : byNetwork.value.filter((d) => !screen.hiddenIds.has(d.id))
  })

  function dialogListRows(dialogs: Dialog[]): Row[] {
    return dialogs.map((dialog) => ({
      id: dialog.id,
      time: dialog.lastMessage?.timestamp ?? dialog.createdAt ?? 0,
      dialog,
    }))
  }

  const visibleRows = computed(() => dialogListRows(visibleDialogs.value))
  const unreadCount = computed(
    () =>
      visibleDialogs.value.filter((d) => !d.invite && hasNew(d)).length +
      (screen.view === 'only' || meshOnly.value ? 0 : channels.withNew)
  )
  const inviteCount = computed(() => visibleRows.value.filter((row) => row.dialog?.invite).length)

  const screenedHere = computed<number>(
    () => byNetwork.value.filter((d) => screen.hiddenIds.has(d.id) && inKind(d)).length
  )

  const dialogRows = computed(() =>
    visibleRows.value.filter((row) => row.dialog && inKind(row.dialog))
  )

  /** Каналы по свежести последнего поста; ещё не загруженный — по времени добавления. */
  const channelRows = computed<Row[]>(() =>
    meshOnly.value
      ? []
      : channels.addresses
          .map((address) => ({
            id: channelChatId(address),
            time: channels.summaries[address]?.last?.time ?? channels.doc.items[address]?.t ?? 0,
            channel: address,
          }))
          .sort((a, b) => b.time - a.time)
  )

  /** Чаты уже по порядку — каналы вставляются между ними по времени. */
  function mergeByTime(dialogs: Row[], channelList: Row[]): Row[] {
    const out: Row[] = []
    let i = 0
    for (const d of dialogs) {
      while (i < channelList.length && channelList[i]!.time > d.time) {
        out.push(channelList[i++]!)
      }
      out.push(d)
    }
    return out.concat(channelList.slice(i))
  }

  /** Закреплённые чаты — сверху по порядку закрепления (lib/chat-pins). */
  const pinOfRow = (row: Row): number | undefined => row.dialog?.pinned

  const shown = computed<Row[]>(() => {
    // Каналы фильтр не прячет — среди «только скрытых» их нет.
    if (screen.view === 'only') return pinnedFirst(dialogRows.value, pinOfRow)
    if (unreadOnly.value) {
      const [pinned, rest] = splitPinned(dialogRows.value)
      const fresh = channelRows.value.filter((r) => r.channel && channels.newCount(r.channel))
      return [...pinned, ...mergeByTime(rest, fresh)]
    }
    if (!showAll.value && !isOn('channels')) return pinnedFirst(dialogRows.value, pinOfRow)
    if (!showAll.value && !isOn('direct') && !isOn('groups')) return channelRows.value
    // Каналы закрепить нельзя: встают по времени среди незакреплённых.
    const [pinned, rest] = splitPinned(dialogRows.value)
    return [...pinned, ...mergeByTime(rest, channelRows.value)]
  })

  function splitPinned(rows: Row[]): [Row[], Row[]] {
    const ordered = pinnedFirst(rows, pinOfRow)
    const count = ordered.findIndex((r) => pinOfRow(r) === undefined)
    return count === -1 ? [ordered, []] : [ordered.slice(0, count), ordered.slice(count)]
  }

  // Поиск идёт по всем чатам, какой бы раздел ни был выбран.
  const searchCandidates = computed<SearchCandidate<Row>[]>(() =>
    mergeByTime(dialogListRows(byNetwork.value), channelRows.value).map((row) => ({
      item: row,
      name:
        row.dialog?.partner.name ??
        (row.channel
          ? channelAuthor(
              row.channel,
              store.userProfiles[row.channel],
              channels.summaries[row.channel]
            ).name
          : ''),
    }))
  )

  const {
    isOpen: searchOpen,
    query: searchQuery,
    isSearching,
    chats: foundChats,
    tooShort,
    people,
    peopleLoading,
    peopleDone,
    peopleFailed,
    close,
  } = useChatSearch(
    searchCandidates,
    () => auth.address,
    chatSearchOpen,
    () => meshOnly.value
  )

  function closeSearch() {
    if (actions.persistentSearch) searchQuery.value = ''
    else close()
  }
  const peopleExpanded = ref(false)
  watch(searchQuery, () => (peopleExpanded.value = false))
  const shownPeople = computed<SearchUserResult[]>(() =>
    peopleExpanded.value ? people.value : people.value.slice(0, PEOPLE_COLLAPSED)
  )

  // Сообщения во всех чатах: в переписках Matrix, куда вступили.
  const chatStore = useMessengerChatStore()
  const archive = useMessengerArchiveStore()
  const uiStore = useMessengerUiStore()
  const messageChats = computed<Dialog[]>(() =>
    meshOnly.value ? [] : props.dialogs.filter((d) => !d.invite && !isMeshDialogId(d.id))
  )
  const dialogById = computed(() => new Map(props.dialogs.map((d) => [d.id, d])))
  const {
    active: messagesActive,
    tokens: messageTokens,
    shown: foundMessages,
    hasMore: messagesHasMore,
    reading: messagesReading,
    more: moreMessages,
    flush,
  } = useMessageSearch({
    query: searchQuery,
    open: () => isSearching.value,
    chats: () => messageChats.value,
    loaded: (id) => chatStore.messages[id],
    recent: (id) => chatStore.recentMessages(id),
    archived: (id) => archive.readChat(id),
  })

  const searchInputRef = useTemplateRef<{ $el?: HTMLInputElement } | HTMLInputElement>(
    'searchInputRef'
  )

  // Зашли в чат и вернулись — список и выдача поиска на том же месте.
  const listRef = useTemplateRef<{ $el?: unknown } | HTMLElement>('listRef')
  const searchListRef = useTemplateRef<{ $el?: unknown } | HTMLElement>('searchListRef')
  useListScrollMemory(listRef, 'chats', () => auth.address ?? '')
  useListScrollMemory(searchListRef, 'search', () => `${auth.address ?? ''} ${searchQuery.value}`)

  // Лупа в шапке открыла поле — сразу в него ввод.
  watch(
    searchOpen,
    async (open) => {
      if (!open || actions.persistentSearch) return
      await nextTick()
      const el = searchInputRef.value
      ;(el && '$el' in el ? el.$el : (el as HTMLInputElement | null))?.focus()
    },
    { immediate: true }
  )

  function personName(u: SearchUserResult): string {
    return safeDecode(u.name) || shortAddress(u.address)
  }

  function personAvatar(u: SearchUserResult): string | undefined {
    return resolveImageUrl(typeof u.i === 'string' ? u.i : undefined)
  }

  function pickChat(id: string): void {
    closeSearch()
    actions.select(id)
  }

  /** Человек из сети: есть переписка — откроется она, нет — новый чат с ним. */
  function pickPerson(u: SearchUserResult): void {
    closeSearch()
    if (actions.person) return actions.person(u)
    void store.openInviteWithAddress(u.address, u as UserProfile)
  }

  /**
   * Найденное сообщение: чат открывается на нём, с тем же запросом в поиске по
   * переписке (chat-room). Выдача остаётся — к ней можно вернуться, как в Telegram.
   */
  function pickMessage(hit: MessageHit): void {
    if (actions.message) return actions.message(hit)
    uiStore.searchJump = { chatId: hit.chatId, query: searchQuery.value, message: hit.message }
    actions.select(hit.chatId)
  }

  /** Enter — первое найденное: сначала свои чаты, потом люди, потом сообщения. */
  function pickFirst(): void {
    flush()
    const chat = foundChats.value[0]
    if (chat) return pickChat(chat.id)
    const person = people.value[0]
    if (person) return pickPerson(person)
    const hit = foundMessages.value[0]
    if (hit) pickMessage(hit)
  }

  /** Пустой список без каналов: чего именно нет. С каналами — подсказка, как их завести. */
  const emptyText = computed<string | null>(() => {
    if (unreadOnly.value) return 'messenger.filterUnreadEmpty'
    if (invitesOnly.value) return 'messenger.filterInvitesEmpty'
    if (showAll.value) return null
    if (isOn('direct') && isOn('groups')) return 'messenger.filterChatsEmpty'
    if (isOn('direct')) return 'messenger.filterDirectEmpty'
    return 'messenger.filterGroupsEmpty'
  })

  /** Где есть новое: переписки с непрочитанным и каналы с новыми постами. */
  const hiddenNew = computed<Record<ChatKind, number>>(() => {
    const unread = visibleDialogs.value.filter(hasNew)
    const groups = unread.filter(isGroupDialog).length
    return {
      direct: unread.length - groups,
      groups,
      channels: meshOnly.value ? 0 : channels.withNew,
    }
  })

  // Имена в мозаике группы и в «Анна: …» — из профилей Bastyon. Список с
  // прошлого запуска приходит раньше синка, и без запроса там стояли адреса.
  // Авторы каналов — оттуда же.
  watch(
    () => [props.dialogs, channels.addresses] as const,
    ([list, channelAddresses]) => {
      const missing = new Set<string>()
      for (const d of list) {
        if (!d.group) continue
        const ids = d.lastMessage
          ? [...d.group.previewIds, d.lastMessage.senderId]
          : d.group.previewIds
        for (const id of ids) {
          const address = getAddressFromMatrixId(id)
          if (address && !store.userProfiles[address]) missing.add(address)
        }
      }
      for (const address of channelAddresses) {
        if (!store.userProfiles[address]) missing.add(address)
      }
      if (missing.size) void store.fetchProfiles([...missing])
    },
    { immediate: true }
  )

  // Строки каналов — с ноды, пока список на экране: свёрнутое окошко на
  // компьютере остаётся в странице, но опрашивать ноду ему незачем.
  const listShown = computed<boolean>(() => store.isOpen || store.isFullScreen)
  watch(listShown, (shown) => {
    if (shown) void channels.refresh()
  })

  let refreshTimer: ReturnType<typeof setInterval> | null = null
  onMounted(() => {
    if (listShown.value) void channels.refresh()
    refreshTimer = setInterval(() => {
      if (listShown.value && !document.hidden) void channels.refresh()
    }, CHANNELS_REFRESH_EVERY)
  })
  onBeforeUnmount(() => {
    if (refreshTimer) clearInterval(refreshTimer)
    // Открыли чат или закрыли окно — к списку вернутся без поиска.
    closeSearch()
  })

  return {
    store,
    screen,
    networkFilter,
    filterNetwork,
    showNetworks,
    filters,
    unreadOnly,
    unreadCount,
    invitesOnly,
    showAll,
    isOn,
    chatsLoading,
    inviteCount,
    screenedHere,
    shown,
    searchOpen,
    searchQuery,
    isSearching,
    foundChats,
    tooShort,
    people,
    peopleLoading,
    peopleDone,
    peopleFailed,
    closeSearch,
    peopleExpanded,
    shownPeople,
    dialogById,
    messagesActive,
    messageTokens,
    foundMessages,
    messagesHasMore,
    messagesReading,
    moreMessages,
    personName,
    personAvatar,
    pickChat,
    pickPerson,
    pickMessage,
    pickFirst,
    emptyText,
    hiddenNew,
  }
}
