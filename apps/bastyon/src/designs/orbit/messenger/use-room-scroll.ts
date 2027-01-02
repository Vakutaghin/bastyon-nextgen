import { computed, useTemplateRef, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerChatStore } from '@/features/messenger/store/messenger-chat-store'
import { isMeshDialogId } from '@/mesh/ids'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { useRowWindow } from '@/features/messenger/room/use-row-window'

const EDGE = 150

export interface RoomPosition {
  id: string
  offset: number
}

export function useRoomScroll(props: { chatId: string; positions: Map<string, RoomPosition> }) {
  const store = useMessengerStore()
  const viewport = useTemplateRef<HTMLElement>('viewport')
  const content = useTemplateRef<HTMLElement>('content')
  const away = ref(false)
  const room = props.chatId
  const chat = useMessengerChatStore()
  const requesting = ref(false)
  const loading = computed(() => requesting.value || store.isMessagesLoading || chat.isLoadingMore)
  const canLoad = computed(() => {
    const h = store.activeHistory
    if (!room || store.activeChatId !== room || h?.error || h?.invitedBy) return false
    return (
      store.hasOlderMesh || (!!h && (!h.reachedStart || !!h.archiveMore) && !isMeshDialogId(room))
    )
  })
  let position = props.positions.get(room)
  let lastTop = 0
  let requestedFrom: string | undefined
  const { shown, hidden, hiddenBelow, focus, showMore, showNewer, toBottom } = useRowWindow(
    computed(() => store.activeMessages),
    (m) => m.id,
    () => room
  )
  if (position) focus(position.id)
  let observer: ResizeObserver | undefined
  let frame = 0
  const rows = () => Array.from(content.value?.querySelectorAll<HTMLElement>('[data-event]') ?? [])
  function remember() {
    const el = viewport.value
    if (!el) return
    lastTop = el.scrollTop
    away.value = hiddenBelow.value > 0 || el.scrollHeight - el.clientHeight - el.scrollTop > 32
    if (!away.value) {
      position = undefined
      return
    }
    const top = el.getBoundingClientRect().top
    const row = rows().find((node) => node.getBoundingClientRect().bottom > top)
    if (row) position = { id: row.dataset.event!, offset: row.getBoundingClientRect().top - top }
  }
  function scroll() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const el = viewport.value
      if (!el) return
      const upwards = el.scrollTop < lastTop
      remember()
      if (el.scrollTop >= EDGE) requestedFrom = undefined
      if (upwards && el.scrollTop < EDGE) void older(true)
      if (hiddenBelow.value && el.scrollHeight - el.clientHeight - el.scrollTop < EDGE) showNewer()
    })
  }
  async function older(automatic = false) {
    if (loading.value || store.activeChatId !== room || !viewport.value) return
    if (!automatic) remember()
    if (hidden.value) return showMore()
    if (!canLoad.value) return
    const first = shown.value[0]?.id ?? ''
    // Пустая страница и изменение высоты индикатора не должны зациклить запросы.
    if (automatic && first === requestedFrom) return
    requestedFrom = first
    showMore()
    requesting.value = true
    try {
      await store.loadMoreMessages(room)
    } catch {
      if (viewport.value && store.activeChatId === room)
        appToast.error({ message: t('messenger.history.loadFailed') })
    } finally {
      requesting.value = false
    }
  }
  function fillViewport() {
    const el = viewport.value
    if (el && el.clientHeight && el.scrollHeight <= el.clientHeight && !hiddenBelow.value)
      void older(true)
  }
  watch([loading, canLoad], fillViewport, { flush: 'post' })
  function latest() {
    toBottom()
    position = undefined
    void nextTick(bottom)
  }
  function bottom() {
    const el = viewport.value
    if (!el) return
    el.scrollTop = el.scrollHeight
    lastTop = el.scrollTop
    position = undefined
    away.value = false
  }
  // Держим первую видимую строку при догрузке сверху и при смене ширины окна.
  function restore() {
    const el = viewport.value
    if (!el || !store.activeMessages.length) return
    if (!position) return bottom()
    const anchor = position
    const node = rows().find((row) => row.dataset.event === anchor.id)
    if (node) {
      el.scrollTop +=
        node.getBoundingClientRect().top - el.getBoundingClientRect().top - anchor.offset
      remember()
    } else if (!store.isMessagesLoading) latest()
  }
  onMounted(() => {
    restore()
    observer = new ResizeObserver(() => {
      restore()
      fillViewport()
    })
    if (viewport.value) observer.observe(viewport.value)
    if (content.value) observer.observe(content.value)
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    cancelAnimationFrame(frame)
    if (position) props.positions.set(room, position)
    else props.positions.delete(room)
  })
  async function reveal(id: string) {
    if (!focus(id)) return false
    await nextTick()
    const node = rows().find((row) => row.dataset.event === id)
    const el = viewport.value
    if (!node || !el || store.activeChatId !== room) return false
    el.scrollTop +=
      node.getBoundingClientRect().top -
      el.getBoundingClientRect().top -
      Math.max(0, (el.clientHeight - node.offsetHeight) / 2)
    remember()
    return true
  }
  return {
    shown,
    hidden,
    hiddenBelow,
    loading,
    canLoad,
    older,
    away,
    latest,
    scroll,
    reveal,
    viewport,
  }
}
