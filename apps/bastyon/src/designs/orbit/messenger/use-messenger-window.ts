import { useWidgetPosition } from './use-widget-position'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useViewport } from '@/composables/use-viewport'
import { useElementRef } from '@/services/layers/trigger'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerChannelsStore } from '@/features/messenger/store/messenger-channels-store'
import { SCREEN_VIEWS } from '@/features/messenger/store/messenger-screen-store'
import { channelAddressOf } from '@/features/messenger/lib/channels'
import { useChatList } from '@/features/messenger/list/use-chat-list'
import type { MessageHit } from '@/features/messenger/list/use-message-search'
import type { RoomPosition } from './use-room-scroll'
import { useDialog } from '../overlays/use-dialog'

export function useMessengerWindow() {
  const store = useMessengerStore()
  const channels = useMessengerChannelsStore()
  const router = useRouter()
  const { t } = useI18n()
  const { isMobileOrTablet: mobile } = useViewport()
  const full = computed(() => mobile.value || store.isFullScreen)
  // Только непринятое приглашение показываем без открытия переписки.
  const preview = ref('')
  const target = computed(() => (store.inviteViewActive ? store.lastTargetAddress : null))
  const selected = computed(() => store.activeChatId || (target.value ? '' : preview.value))
  const hit = ref<MessageHit & { query: string }>()
  const roomView = ref<{ back: () => boolean; toggleSearch: () => void } | null>(null)
  const positions = new Map<string, RoomPosition>()
  const current = computed(() => store.dialogs.find((d) => d.id === selected.value))
  const channel = computed(() => channelAddressOf(selected.value))
  const inviter = computed(() => current.value?.invite?.by ?? store.activeHistory?.invitedBy)
  const room = computed(
    () => !channel.value && inviter.value === undefined && !!(target.value || store.activeChatId)
  )
  const detail = computed(() => !!(selected.value || target.value) && (!full.value || mobile.value))
  const panel = useElementRef()
  let trigger: HTMLElement | null = null
  function select(id: string, message?: MessageHit) {
    if (!detail.value && document.activeElement instanceof HTMLElement)
      trigger = document.activeElement
    hit.value = message ? { ...message, query: list.searchQuery.value } : undefined
    if (store.dialogs.find((d) => d.id === id)?.invite) {
      store.activeChatId = null
      store.clearInviteTarget()
      preview.value = id
    } else {
      preview.value = ''
      if (store.activeChatId !== id) void store.openChat(id, true)
    }
    if (detail.value)
      void nextTick(() => panel.el.value?.querySelector<HTMLElement>('[data-back]')?.focus())
  }
  watch([selected, target], ([id, address]) => {
    if (store.activeChatId || address) preview.value = ''
    if (hit.value?.chatId !== id) hit.value = undefined
  })
  function clear() {
    preview.value = ''
    hit.value = undefined
    store.activeChatId = null
    store.clearInviteTarget()
    void nextTick(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    })
  }
  function profile(address: string) {
    store.closeFullScreen()
    void router.push({ name: 'profile', params: { userName: address } })
  }
  const list = useChatList(store, ref(true), {
    persistentSearch: true,
    select,
    message: (m) => select(m.chatId, m),
  })
  const { screen } = list
  const views = computed(() => [
    ...SCREEN_VIEWS.map((id) => ({
      id,
      label: t(`messenger.screen.view_${id}`),
      checked: screen.view === id,
    })),
    { id: 'manage', label: t('messenger.screen.manage') },
  ])
  const screenLabel = computed(() => {
    const n = screen.hiddenIds.size
    const title = n ? t('messenger.screen.menuTitle', { n }, n) : t('messenger.screen.noneHidden')
    return screen.hiddenWithNew
      ? title +
          '. ' +
          t('messenger.screen.withNew', { n: screen.hiddenWithNew }, screen.hiddenWithNew)
      : title
  })
  function view(id: string) {
    if (id === 'manage') screen.manageOpen = true
    const mode = SCREEN_VIEWS.find((v) => v === id)
    if (mode) screen.setView(mode)
  }
  function back() {
    if (roomView.value?.back()) return
    if (detail.value) clear()
    else if (list.searchQuery.value) list.closeSearch()
    else if (selected.value || target.value) clear()
    else store.closeFullScreen()
  }
  const { setBackdrop, setDialog } = useDialog(() => full.value, back, { keepSurface: true })
  function setPanel(el: Parameters<typeof panel.setRef>[0]) {
    panel.setRef(el)
    setDialog(el)
  }
  onMounted(() => {
    if (!full.value) panel.el.value?.focus({ preventScroll: true })
  })
  watch(
    () =>
      (preview.value && !current.value) ||
      (!!channel.value && !channels.addresses.includes(channel.value)),
    (gone) => {
      if (gone) clear()
    }
  )
  watch(
    () => screen.view,
    () => {
      if (
        current.value &&
        !list.isSearching.value &&
        !list.shown.value.some((row) => row.id === selected.value)
      )
        clear()
    }
  )
  watch([selected, () => screen.hiddenIds.has(selected.value)], ([id, hidden], [previous]) => {
    if (id === previous && hidden && !screen.showHidden) clear()
  })
  // При получении новой версии списка приглашение могло исчезнуть или уже быть принято.
  watch(
    () => current.value?.invite,
    (next, previous) => {
      if (
        !previous ||
        next ||
        !preview.value ||
        !current.value ||
        current.value.id !== preview.value
      )
        return
      if (list.invitesOnly.value) clear()
      else select(current.value.id)
    }
  )
  return {
    ...list,
    widget: useWidgetPosition(panel.el, full),
    mobile,
    full,
    selected,
    target,
    inviter,
    room,
    positions,
    hit,
    roomView,
    current,
    channel,
    detail,
    select,
    clear,
    profile,
    views,
    view,
    screenLabel,
    setBackdrop,
    setPanel,
  }
}
