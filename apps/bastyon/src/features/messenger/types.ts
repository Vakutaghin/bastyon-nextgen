import type { UserMark } from '@/helpers/profile/user-mark'

export interface User {
  id: string
  name: string
  avatar?: string
  online?: boolean
  verified?: boolean
  /** Значок у аватара: проверенный, модератор, «акула». */
  mark?: UserMark | null
}

/** Одна агрегированная реакция (эмодзи + количество + поставил ли текущий пользователь) */
export interface MessageReaction {
  key: string
  count: number
  my?: boolean
}

/**
 * Метаданные вложения (Matrix `content.info` + локальные поля прогресса).
 * Свободная по форме структура декодированного Matrix-контента: известные поля
 * типизированы, остальные доступны через индексную сигнатуру.
 */
export interface MessageInfo {
  mimetype?: string
  size?: number
  duration?: number
  w?: number
  h?: number
  uploadProgress?: number
  url?: string
  httpUrl?: string
  posterUrl?: string | null
  thumbnail_url?: string
  thumbnail_info?: Record<string, unknown>
  secrets?: Record<string, unknown>
  [key: string]: unknown
}

/**
 * Сеть диалога: Matrix (по умолчанию, поле не задано) или mesh-сеть через
 * радио (src/mesh). У mesh-диалогов id начинается с `mesh:`.
 */
export type ChatTransport = 'matrix' | 'meshcore' | 'meshtastic' | 'lxmf' | 'rrc'

/** Диалог или сообщение идёт через mesh-сеть (MeshCore, Meshtastic, Reticulum/LXMF). */
export function isMeshTransport(
  t: ChatTransport | undefined
): t is 'meshcore' | 'meshtastic' | 'lxmf' | 'rrc' {
  return t === 'meshcore' || t === 'meshtastic' || t === 'lxmf' || t === 'rrc'
}

export interface Message {
  id: string
  chatId: string
  senderId: string
  senderName?: string
  text: string
  type?: 'text' | 'audio' | 'image' | 'video' | 'file' | 'transaction'
  url?: string
  info?: MessageInfo
  rawContent?: Record<string, unknown> | null
  timestamp: number
  read: boolean
  /** `delivered` — mesh: радио получателя подтвердило (ACK), прочтения там нет. */
  status: 'sending' | 'sent' | 'delivered' | 'read' | 'failed'
  /** Реакции на сообщение (эмодзи), заполняется из Matrix m.reaction */
  reactions?: MessageReaction[]
  /** Ответ на сообщение: event_id оригинала (Matrix m.in_reply_to). Превью
   *  резолвится в message-item по store.messages текущего диалога. */
  replyTo?: { id: string }
  /** Пришло зашифрованным (E2E): OG-превью ссылок для таких не запрашиваем (S33). */
  encrypted?: boolean
  directOnly?: boolean
  // Local failed echo only. Persisted inside the sealed outbox, never sent to Matrix.
  audience?: string
  delivery?: { txnId: string; device?: string; uncertain: boolean }
  /** Не задано — Matrix. */
  transport?: ChatTransport
  /** Meshtastic: у сообщения есть id пакета — на него можно ответить и отреагировать по радио. */
  meshReplyable?: boolean
  deliveryUnknown?: boolean
  /** Удалено (redaction): в ленте — отметка, кто и когда удалил. */
  deleted?: { by: string; at: number }
  /** Когда исправлено (последняя правка): в тексте — исправленное (lib/chat-edits). */
  editedAt?: number
  /** Взято из копии на устройстве: в загруженной с сервера ленте его нет. */
  archived?: boolean
  /** На сервере его уже нет (стёр по сроку хранения): есть только на этом устройстве. */
  localOnly?: boolean
}

/** Групповой чат Matrix: сколько в нём людей и кого показать вместо аватара. */
export interface DialogGroup {
  /** Вступившие и приглашённые, вместе с собой. */
  memberCount: number
  /** Matrix-id до четырёх участников, кроме себя: мозаика вместо аватара. */
  previewIds: string[]
  /** Открытая группа: войти может любой (join rule public). */
  isPublic?: boolean
  /** Описание группы (m.room.topic). */
  topic?: string
  /**
   * Сообщения идут без шифрования: группа открытая или в ней от 50 участников
   * (store/messenger-chat-store/encryption-rule). Нет поля — шифруется.
   */
  unencrypted?: 'public' | 'large'
}

export interface Dialog {
  id: string
  /** У группы — сама комната: её id, название и картинка. */
  partner: User
  unreadCount: number
  /** Последнее непрочитанное обращение ко мне в группе, для сверки с квитанцией. */
  unreadMentionId?: string
  lastMessage?: Message
  /**
   * Самое раннее событие ленты, у приглашения — время приглашения (Unix, мс):
   * по нему диалог без сообщений встаёт в общий ряд.
   */
  createdAt?: number
  /** Не задано — Matrix. */
  transport?: ChatTransport
  /** Mesh: личный диалог с узлом, канал или комната (room server MeshCore). */
  meshKind?: 'direct' | 'channel' | 'room'
  /** Mesh-канал: открытый (Public, #тег, ключ по умолчанию) или приватный. */
  channelKind?: 'public' | 'hashtag' | 'private'
  /** Matrix-группа; у личного чата не задано. */
  group?: DialogGroup
  /** «Без звука»: правило уведомлений комнаты, общее с прежним клиентом. */
  muted?: boolean
  /** В NextGen уведомлять только о прямых упоминаниях в группе. */
  mentionsOnly?: boolean
  /** Без звука сервер не считает непрочитанные — есть ли новое, видно по отметке прочтения. */
  hasUnread?: boolean
  /** Нас пригласили, а мы ещё не вступили: кто пригласил (matrix-id). Ленты до вступления нет. */
  invite?: { by: string }
  /** Адресат личного чата вышел и больше не получит сообщения этой комнаты. */
  peerLeft?: boolean
  /** Личный чат начали вы (создатель комнаты): фильтр входящих его не прячет. */
  startedByMe?: boolean
  /** Закреплён сверху списка: порядок метки `m.favourite`, меньше — выше (lib/chat-pins). */
  pinned?: number
}

/** Переписка на несколько человек: группа Matrix, канал или комната mesh-сети. */
export function isGroupDialog(d: Pick<Dialog, 'group' | 'meshKind'>): boolean {
  return !!d.group || d.meshKind === 'channel' || d.meshKind === 'room'
}
