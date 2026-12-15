import { computed, useTemplateRef, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useMessengerStore } from '@/features/messenger/store'
import { useRowWindow } from '@/features/messenger/room/use-row-window'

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
  let position = props.positions.get(room)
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
      remember()
      if (hidden.value && el.scrollTop < 150) showMore()
      if (hiddenBelow.value && el.scrollHeight - el.clientHeight - el.scrollTop < 150) showNewer()
    })
  }
  function older() {
    remember()
    if (hidden.value) showMore()
    else void store.loadMoreMessages(room)
  }
  function latest() {
    toBottom()
    position = undefined
    void nextTick(bottom)
  }
  function bottom() {
    const el = viewport.value
    if (!el) return
    el.scrollTop = el.scrollHeight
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
    observer = new ResizeObserver(restore)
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
  return { shown, hidden, older, away, latest, scroll, reveal, viewport }
}
