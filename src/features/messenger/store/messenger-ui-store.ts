// UI-состояние мессенджера: открытие/закрытие, полноэкранность, активный диалог, invite

import { defineStore } from 'pinia'
import { ref, computed, shallowRef, watch, onScopeDispose } from 'vue'

import { loadDialogsSnapshot } from './messenger-store/dialogs-snapshot'
import { isAppHidden, onAppForeground } from '@/helpers/common/app-foreground'
import type { Dialog, Message } from '../types'

/** Переход к сообщению из поиска по всем чатам. */
export interface SearchJump {
  chatId: string
  /** Запрос, как его набрали: им же ищет переписка. */
  query: string
  message: Message
}

/** Виды строк списка: личные переписки, группы (и каналы/комнаты mesh), каналы авторов. */
export type ChatKind = 'direct' | 'groups' | 'channels'

export const CHAT_KINDS: readonly ChatKind[] = ['direct', 'groups', 'channels']

/**
 * Что показывает список: виды строк в порядке CHAT_KINDS. Пусто — «Все»; все
 * три вида сразу тоже сводятся к «Все».
 */
export type ChatFilter = readonly (ChatKind | 'invites' | 'unread')[]

/**
 * Выбранный фильтр помнится на устройстве: один и тот же у виджета и
 * полноэкранного мессенджера и после перезапуска.
 */
const CHAT_FILTER_KEY = 'BST_MSG_CHAT_FILTER'

/**
 * Сколько ошибка синка держится, прежде чем встать красной полосой. Телефон,
 * вернувшись из фона, теряет соединения: первый запрос падает, а через миг
 * связь есть — полоса мигала на секунду. Пока не прошло, обрыв виден значком
 * «Нет связи, переподключаюсь…» в шапке (lib/messenger-activity).
 *
 * Дольше паузы, после которой SDK проверяет связь снова (5–10 с после
 * неудачной проверки): при 8 с одна неудачная проверка и удачная следующая
 * успевали показать полосу на миг.
 */
export const SYNC_ERROR_GRACE_MS = 12_000

/** Виды по порядку, без повторов; все три — это «Все». */
function normalizeChatFilter(kinds: readonly string[]): ChatFilter {
  if (kinds.includes('invites')) return ['invites']
  if (kinds.includes('unread')) return ['unread']
  const out = CHAT_KINDS.filter((k) => kinds.includes(k))
  return out.length === CHAT_KINDS.length ? [] : out
}

function readChatFilter(): ChatFilter {
  try {
    const v = localStorage.getItem(CHAT_FILTER_KEY) ?? ''
    // До 0.13.5 «Переписки» были личными и группами вместе.
    if (v === 'chats') return ['direct', 'groups']
    return normalizeChatFilter(v.split(','))
  } catch {
    return []
  }
}

export const useMessengerUiStore = defineStore('messenger-ui', () => {
  const isOpen = ref(false)
  const isFullScreen = ref(false)
  const activeChatId = ref<string | null>(null)
  const dialogs = ref<Dialog[]>([])

  /** true только при явном открытии приглашения (профиль/пост) */
  const inviteViewActive = ref(false)
  const lastTargetAddress = ref<string | null>(null)

  const isLoading = ref(false)
  const isMessagesLoading = ref(false)
  /** true после первой успешной загрузки списка диалогов */
  const dialogsLoadedOnce = ref(false)

  /**
   * Сообщение, выбранное в поиске над списком чатов: открытый чат встаёт на
   * нём с тем же запросом в поиске по переписке (chat-room) и забывает это.
   */
  const searchJump = shallowRef<SearchJump | null>(null)

  // Открытие чата сразу обнуляет непрочитанное, поэтому цель сохраняем до загрузки истории.
  const mentionJump = shallowRef<{ chatId: string; id: string } | null>(null)
  watch(activeChatId, (id) => {
    if (mentionJump.value?.chatId !== id) mentionJump.value = null
  })

  const chatFilter = ref<ChatFilter>(readChatFilter())
  /** Группа, чьё окно с участниками сейчас открыто. */
  const groupInfoChatId = ref<string | null>(null)

  const syncState = ref<string>('STOPPED')
  // Текст ошибки собирают при чтении: баннер, висящий при смене языка,
  // переводится вместе с интерфейсом. Строка присваивается как есть.
  const syncErrorText = shallowRef<(() => string) | null>(null)
  const syncError = computed<string | null>({
    get: () => syncErrorText.value?.() ?? null,
    set: (text) => {
      syncErrorText.value = text === null ? null : () => text
    },
  })
  /** Ошибка синка, переводимая на ходу: `text` зовёт t() при каждом показе. */
  function setSyncError(text: () => string): void {
    syncErrorText.value = text
  }
  /** Безопасная подпись для поддержки с этапом, кодом и временем сбоя. */
  const syncErrorDetail = ref<string | null>(null)
  /** Ошибка держится дольше SYNC_ERROR_GRACE_MS — её показывает полоса. */
  const syncErrorSettled = ref(false)
  let settleTimer: ReturnType<typeof setTimeout> | null = null
  const unsettle = (): void => {
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
    syncErrorSettled.value = false
  }
  const startSettle = (): void => {
    if (syncErrorSettled.value || settleTimer) return
    settleTimer = setTimeout(() => {
      settleTimer = null
      syncErrorSettled.value = true
    }, SYNC_ERROR_GRACE_MS)
  }
  watch(syncErrorText, (text) => (text ? startSettle() : unsettle()))
  // Вернулись из фона: связь могла оборваться, пока приложение было свёрнуто,
  // и полоса, «выстоявшая» отсчёт в фоне, вставала в первую же секунду — до
  // переподключения, которое тут же её убирало. Отсчёт — заново, с возвращения.
  onScopeDispose(
    onAppForeground(() => {
      if (!syncErrorText.value) return
      unsettle()
      startSettle()
    })
  )
  /** Ошибка синка для полосы: короткий обрыв её не показывает. */
  const shownSyncError = computed<string | null>(() =>
    syncErrorSettled.value ? syncError.value : null
  )
  const isSyncStarted = ref(false)
  const isInitInProgress = ref(false)

  const activeDialog = computed<Dialog | null>(() => {
    if (!activeChatId.value) return null
    return dialogs.value.find((d) => d.id === activeChatId.value) || null
  })

  /** Обновить список диалогов (единственная точка мутации) */
  const setDialogs = (newDialogs: Dialog[]): void => {
    dialogs.value = newDialogs
  }

  /** Установить активный чат */
  const setActiveChatId = (id: string | null): void => {
    activeChatId.value = id
  }

  /**
   * Закрыть виджет. Активный чат сбрасываем: свёрнутое окно продолжало
   * считаться «открытым чатом» — сообщения приходили без звука и бейджа, зато
   * серверу уходил read-marker, и собеседник видел «прочитано» (V30).
   */
  const closeWidget = (): void => {
    isOpen.value = false
    activeChatId.value = null
    inviteViewActive.value = false
  }

  /**
   * Виден ли чат на экране прямо сейчас: виджет открыт и вкладка не в фоне.
   * От этого зависят read-markers, звук и уведомления (V30).
   */
  /**
   * Чаты, которые показываются внутри другого: mesh-диалог собеседника с
   * mesh-маршрутом — в его диалоге Bastyon (id mesh-диалога → id комнаты).
   */
  const chatAliases = new Map<string, string>()
  const setChatAlias = (chatId: string, shownIn: string): void => {
    chatAliases.set(chatId, shownIn)
  }

  const isChatOnScreen = (chatId: string | null): boolean => {
    // Полноэкранный режим специально гасит `isOpen` (два окна мессенджера
    // одновременно не показываем), но чат при этом виден.
    if (!isOpen.value && !isFullScreen.value) return false
    if (!chatId) return false
    if (activeChatId.value !== chatId && chatAliases.get(chatId) !== activeChatId.value) {
      return false
    }
    // Свёрнуто — не на экране. На Android страница скрывается секунды через
    // четыре после сворачивания: по одной `document.hidden` пришедшее в эти
    // секунды помечалось прочитанным, без звука и без счётчика на значке.
    if (isAppHidden()) return false
    return true
  }

  /** Переключиться на чат: сбросить invite и установить активный чат */
  const switchToChat = (chatId: string): void => {
    inviteViewActive.value = false
    lastTargetAddress.value = null
    activeChatId.value = chatId
  }

  /** Показать invite-экран для адреса */
  const showInvite = (address: string): void => {
    lastTargetAddress.value = address
    inviteViewActive.value = true
    activeChatId.value = null
  }

  /** Сбросить состояние invite-экрана */
  const clearInviteTarget = (): void => {
    lastTargetAddress.value = null
    inviteViewActive.value = false
  }

  /** Закрыть полноэкранный мессенджер целиком — вместе с чатом и приглашением. */
  const closeFullScreen = (): void => {
    isFullScreen.value = false
    clearInviteTarget()
    closeWidget()
  }

  /** Пометить прочтённым конкретный диалог */
  const markDialogRead = (chatId: string): void => {
    const dialog = dialogs.value.find((d) => d.id === chatId)
    if (!dialog) return
    dialog.unreadCount = 0
    delete dialog.hasUnread
    delete dialog.unreadMentionId
  }

  const setDialogNotifications = (chatId: string, muted: boolean, mentionsOnly: boolean): void => {
    const dialog = dialogs.value.find((d) => d.id === chatId)
    if (!dialog) return
    if (muted) dialog.muted = true
    else delete dialog.muted
    if (mentionsOnly) dialog.mentionsOnly = true
    else delete dialog.mentionsOnly
  }

  /** Закрепление в списке — сразу, не дожидаясь сервера; `undefined` — открепить. */
  const setDialogPinned = (chatId: string, order: number | undefined): void => {
    const dialog = dialogs.value.find((d) => d.id === chatId)
    if (!dialog) return
    if (order === undefined) delete dialog.pinned
    else dialog.pinned = order
  }

  const setChatFilter = (kinds: ChatFilter): void => {
    chatFilter.value = normalizeChatFilter(kinds)
    try {
      localStorage.setItem(CHAT_FILTER_KEY, chatFilter.value.join(',') || 'all')
    } catch {
      /* без хранилища — до перезапуска */
    }
  }

  /** Вид включается и выключается, как флажок; из «Все» — остаётся только он. */
  const toggleChatKind = (kind: ChatKind): void => {
    const on = chatFilter.value
    if (on.length === 0 || on.includes('invites') || on.includes('unread')) setChatFilter([kind])
    else setChatFilter(on.includes(kind) ? on.filter((k) => k !== kind) : [...on, kind])
  }

  const openGroupInfo = (chatId: string): void => {
    groupInfoChatId.value = chatId
  }

  const closeGroupInfo = (): void => {
    groupInfoChatId.value = null
  }

  /** Добавить диалог в начало списка */
  const prependDialog = (dialog: Dialog): void => {
    dialogs.value = [dialog, ...dialogs.value]
  }

  /** Удалить диалог из списка (возвращает удалённый и его индекс для undo) */
  const removeDialog = (chatId: string): { dialog: Dialog | undefined; index: number } => {
    const index = dialogs.value.findIndex((d) => d.id === chatId)
    const dialog = dialogs.value[index]
    if (index !== -1) dialogs.value = dialogs.value.filter((d) => d.id !== chatId)
    return { dialog, index }
  }

  /** Восстановить удалённый диалог (для undo) */
  const restoreDialog = (dialog: Dialog, index: number): void => {
    dialogs.value.splice(index, 0, dialog)
  }

  /** Полный сброс UI при логауте */
  const reset = () => {
    chatAliases.clear()
    isOpen.value = false
    isFullScreen.value = false
    activeChatId.value = null
    dialogs.value = []
    inviteViewActive.value = false
    lastTargetAddress.value = null
    isLoading.value = false
    isMessagesLoading.value = false
    dialogsLoadedOnce.value = false
    syncState.value = 'STOPPED'
    syncError.value = null
    syncErrorDetail.value = null
    unsettle()
    isSyncStarted.value = false
    isInitInProgress.value = false
    groupInfoChatId.value = null
    searchJump.value = null
    mentionJump.value = null
  }

  return {
    isOpen,
    isFullScreen,
    activeChatId,
    dialogs,
    inviteViewActive,
    lastTargetAddress,
    isLoading,
    isMessagesLoading,
    dialogsLoadedOnce,
    syncState,
    syncError,
    shownSyncError,
    syncErrorDetail,
    setSyncError,
    isSyncStarted,
    isInitInProgress,
    chatFilter,
    groupInfoChatId,
    searchJump,
    mentionJump,
    activeDialog,
    setDialogs,
    setActiveChatId,
    closeWidget,
    isChatOnScreen,
    setChatAlias,
    isMeshMuted(id: string, contact: string | null, account: string) {
      const room = chatAliases.get(id)
      const encoded =
        contact &&
        Array.from(contact, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
      const matches = (d: Dialog) =>
        d.id === id ||
        d.id === room ||
        (!!encoded &&
          !d.group &&
          (d.partner.id.startsWith('@' + encoded + ':') ||
            d.partner.id.startsWith('@' + contact + ':')))
      const present = dialogs.value.filter(matches)
      return (
        present.length ? present : contact ? loadDialogsSnapshot(account).filter(matches) : []
      ).some((d) => d.muted)
    },
    clearChatAliases: (room: string) => {
      for (const [key, value] of chatAliases) if (value === room) chatAliases.delete(key)
    },
    switchToChat,
    showInvite,
    clearInviteTarget,
    closeFullScreen,
    markDialogRead,
    setDialogNotifications,
    setDialogPinned,
    setChatFilter,
    toggleChatKind,
    openGroupInfo,
    closeGroupInfo,
    prependDialog,
    removeDialog,
    restoreDialog,
    reset,
  }
})
