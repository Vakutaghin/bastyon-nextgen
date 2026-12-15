import { useMessengerStore } from '@/features/messenger/store'
import { computed, watch, shallowRef } from 'vue'
import type { Message } from '@/features/messenger/types'
import type { MessageMenuRequest } from '../message-menu/types'
import type { MenuAt } from '@/features/messenger/room/use-select-gestures'
import { shareableLink } from '@/features/messenger/room/message-links'
export function useListMenu(
  props: { messages: Message[] },
  getListEl: () => HTMLElement | null,
  messageEl: (id: string) => HTMLElement | null
) {
  const store = useMessengerStore()
  // --- Меню сообщения ---

  /** Открытое меню: чьё и у чего. `seq` — новое открытие монтирует его заново. */
  const menu = shallowRef<{ id: string; seq: number; request: MessageMenuRequest } | null>(null)
  let menuSeq = 0

  /** Сообщение меню — из ленты: реакции и правка видны сразу; удалили — меню закрыто. */
  const menuMessage = computed<Message | null>(() => {
    const id = menu.value?.id
    const found = id ? props.messages.find((m) => m.id === id) : undefined
    return found && !found.deleted ? found : null
  })

  // Сообщение удалили или открыли другой чат — меню закрыто.
  watch(menuMessage, (message) => {
    if (!message) menu.value = null
  })

  function openMenu(message: Message, request: MessageMenuRequest): void {
    menu.value = { id: message.id, seq: ++menuSeq, request }
  }

  function closeMenu(): void {
    menu.value = null
  }

  /** «⋯»: то же меню у кнопки; второе нажатие закрывает. */
  function onItemMenu(message: Message, request: MessageMenuRequest): void {
    const open = menu.value
    if (open && open.id === message.id && open.request.anchor === request.anchor) {
      closeMenu()
      return
    }
    openMenu(message, request)
  }

  /** Ссылка под указателем — её и копировать. */
  function linkAt(target: Element | null): string | null {
    const href = target?.closest('a[href]')?.getAttribute('href')
    return href ? shareableLink(href) : null
  }

  /** Выделенный мышью кусок текста этого сообщения. */
  function selectedTextIn(row: HTMLElement | null): string {
    const sel = typeof window.getSelection === 'function' ? window.getSelection() : null
    if (!row || !sel || sel.isCollapsed || !sel.anchorNode) return ''
    return row.contains(sel.anchorNode) ? sel.toString() : ''
  }

  /** Правая кнопка мыши — меню у курсора; долгое нажатие — у пузыря сообщения. */
  function onRowMenu(id: string, at: MenuAt): void {
    const message = props.messages.find((m) => m.id === id)
    if (!message || message.deleted) return
    const row = messageEl(id)
    const link = linkAt(at.target)
    if (at.touch) {
      const bubble = row?.querySelector<HTMLElement>('[data-menu-anchor]') ?? row
      if (!bubble) return
      const mine = message.senderId === 'me' || message.senderId === store.currentUser.id
      openMenu(message, {
        anchor: bubble,
        placement: mine ? 'bottomRight' : 'bottomLeft',
        touch: true,
        link,
      })
      return
    }
    openMenu(message, {
      anchor: { x: at.x, y: at.y },
      container: getListEl(),
      link,
      selectedText: selectedTextIn(row),
    })
  }

  return { menu, menuMessage, onItemMenu, onRowMenu, closeMenu }
}
