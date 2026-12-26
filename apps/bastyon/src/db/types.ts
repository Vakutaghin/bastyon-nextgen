/**
 * Базовый интерфейс для всех сущностей в базе данных
 */
export interface BaseEntity<TId = number> {
  id?: TId
  createdAt?: number
  updatedAt?: number
}

/**
 * Пример интерфейса для видео данных
 * Можно расширить или заменить на нужные типы
 */
export interface VideoData extends BaseEntity<string> {
  id: string
  url: string
  title?: string
  thumbnail?: string
  duration?: number
  metadata?: Record<string, unknown>
}

/**
 * Пример интерфейса для кэша контента
 */
export interface ContentCache extends BaseEntity {
  key: string
  data: unknown
  expiresAt?: number
}

export type PendingStatus = 'pending' | 'submitted' | 'confirmed' | 'failed'

export interface PendingPostRating extends BaseEntity {
  id?: number
  shareId: string
  userAddress: string
  ratingValue: number
  status: PendingStatus
  txid?: string
  expiresAt: number
  lastError?: string
  postTitle?: string
}

/**
 * Интерфейс для настроек приложения
 */
export interface AppSettings extends BaseEntity<string> {
  key: string
  value: unknown
}

/**
 * Интерфейс для избранных постов
 */
export interface FavoritePost {
  /** Владелец (Р5): избранное per-account. '' — legacy-записи до привязки/аноним. */
  address: string
  id: string
  addedAt: number
}

/**
 * Расшифрованный текст матрикс-сообщения. Ключ — пара (userId, eventId).
 * События в матрице иммутабельны, поэтому кэш можно хранить «вечно».
 * userId нужен, чтобы при смене аккаунта чужие расшифровки не подтекали.
 */
export interface DecryptedMessage {
  userId: string
  eventId: string
  text: string
  createdAt: number
}

/**
 * Уведомление в IDB: привязано к адресу, есть номер блока для подсчёта непрочитанных
 */
export interface StoredNotification {
  address: string
  id: string
  nblock: number
  type: string
  title: string
  description?: string
  time: number
  link?: string
  from?: string
  shareId?: string
  commentId?: string
  /** Комментарий и ответ: корневой комментарий ветки, `''` — сам корневой. */
  parentId?: string
  mesType?: string
  upvoteVal?: number
  /** К комментарию приложены монеты (сумма — в description). */
  donation?: boolean
}

/**
 * Позиция просмотра видео. Ключ — стабильная часть ссылки (хост + путь),
 * см. `helpers/common/video-progress`. Не per-account: это удобство плеера на
 * устройстве, а не данные аккаунта.
 */
export interface VideoProgress {
  id: string
  /** Секунды от начала. */
  position: number
  /** Длительность на момент сохранения — чтобы не продолжать чужой/обрезанный ролик. */
  duration: number
  updatedAt: number
}

/** Статус своего mesh-сообщения; `received` — чужое. */
export type MeshMessageStatus = 'sending' | 'sent' | 'delivered' | 'failed' | 'received'

/**
 * Диалог в mesh-сети (MeshCore, Meshtastic): личный с узлом или канал. История
 * живёт только здесь — радио её не хранит (очередь в его памяти очищается, как
 * только приложение забрало сообщение). Привязан к аккаунту Bastyon.
 */
export interface MeshDialogRecord {
  /**
   * `mesh:mc:<свой ключ, 6 байт>:u:<ключ собеседника, 6 байт>`,
   * `mesh:mt:<свой номер>:u:<номер собеседника>` или `…:g:<id канала>`.
   */
  id: string
  account: string
  network: 'meshcore' | 'meshtastic' | 'lxmf' | 'rrc'
  /** Свой узел (hex): у каждого радио своя переписка. MeshCore — 6 байт ключа, Meshtastic — номер. */
  selfKey: string
  /** room — комната MeshCore (room server): пишут в неё разные люди. */
  kind: 'direct' | 'channel' | 'room'
  /** MeshCore — полный ключ собеседника (если он в контактах радио); Meshtastic — номер узла. */
  peerKey: string | null
  /**
   * Meshtastic: открытый ключ собеседника, каким его видело приложение. База
   * радио меньше и вытесняет старые узлы — перед ЛС ключ отдаётся радио.
   */
  peerPublicKey?: string
  pendingPublicKey?: string
  /** Старые входящие LXMF без статуса подписи уже отделены. */
  pkiChecked?: boolean
  lxmfChecked?: boolean
  unverified?: boolean
  channelKind?: 'public' | 'hashtag' | 'private'
  name: string
  /** Время последнего сообщения, мс; 0 — сообщений нет. */
  lastTs: number
  lastText: string
  lastMine: boolean
  unread: number
  /** Создан, мс. */
  createdAt: number
}

/** Вложение LXMF: картинка, файл или голос; байты — в самой записи. */
export interface MeshAttachment {
  kind: 'image' | 'file' | 'audio'
  name: string
  mime: string
  data: Uint8Array
}

export interface MeshMessageRecord {
  /** Content-free replay receipt, excluded from history. */
  locallyDeleted?: true
  id: string
  dialogId: string
  account: string
  /**
   * Одно сообщение — одна запись: радио повторяет ЛС, пока не дойдёт ACK, и
   * каждая копия приходит получателю заново. Для чужих — отправитель, его время
   * и текст; для своих — id записи.
   */
  dedupKey: string
  /** Когда отправлено или получено здесь, мс: по нему порядок в чате. */
  ts: number
  /** Время по часам отправителя, секунды. */
  senderTs: number
  mine: boolean
  senderId: string
  senderName: string | null
  text: string
  status: MeshMessageStatus
  attempt?: number
  flood?: boolean
  error?: string
  hops?: number | null
  snr?: number | null
  /** Meshtastic: id пакета — на него ссылаются ответы и реакции. */
  packetId?: number
  /** Meshtastic: ответ на пакет с этим id. */
  replyToPacket?: number
  /** Meshtastic: реакция (text — эмодзи) на пакет с этим id; отдельным сообщением не показывается. */
  reactionTo?: number
  /** Meshtastic: ЛС пришло зашифрованным ключами узлов (PKI). */
  pki?: boolean
  /** Кто-то ретранслировал, но получатель ещё не подтвердил. */
  relayed?: boolean
  /** LXMF: id сообщения (хэш), по нему приходят статусы доставки. */
  lxmfId?: string
  lxmfRelation?: {
    kind: 'reply' | 'reaction' | 'comment' | 'continuation'
    target: string
    quote?: string
  }
  /** Rendering hint only. Message bodies always remain plain text. */
  lxmfRenderer?: number
  routeSignature?: string
  routedContact?: string
  lxmfSignature?: 'verified' | 'unknown'
  /** LXMF: вложения (картинка, файлы, голос). */
  attachments?: MeshAttachment[]
}

/**
 * Сообщение чата, сохранённое на устройстве: сервер чатов стирает переписку
 * через три месяца. Открыто — только то, что видит и сервер (чат, id события,
 * время); остальное — `data`, AES-GCM ключом от ключа аккаунта.
 */
export interface ChatArchiveRecord {
  /** Адрес аккаунта Bastyon. */
  account: string
  chatId: string
  /** Id события Matrix (`$…`). */
  id: string
  /** Время события по серверу, мс. */
  ts: number
  iv: Uint8Array
  data: Uint8Array
}

/**
 * Неотправленное сообщение (чат-сервер не принял, приложение закрыли): живёт
 * на устройстве, пока его не отправят снова или не удалят. Сообщение и
 * вложение — шифротекстом (messenger/lib/archive-crypto, ключ `outbox-v1`).
 */
export interface ChatOutboxRecord {
  /** Адрес аккаунта Bastyon. */
  account: string
  /** Локальный id сообщения (`local-…`, `~…`). */
  id: string
  chatId: string
  /** Когда сообщение написали, мс. */
  ts: number
  iv: Uint8Array
  data: Uint8Array
  /** Вложение (голосовое, фото, видео, файл). */
  blob?: { iv: Uint8Array; data: Uint8Array }
  /** Обложка видео. */
  poster?: { iv: Uint8Array; data: Uint8Array }
}

/** Сохранённый на устройстве чат: подпись для настроек и ход догрузки истории. */
export interface ChatArchiveChat {
  account: string
  chatId: string
  /** Название и картинка чата шифротекстом: комнаты может уже не быть. */
  iv?: Uint8Array
  data?: Uint8Array
  /** Сообщения с этим временем и раньше сервер уже стёр, мс; 0 — не знаем. */
  goneBefore: number
  /** Догрузка истории с сервера: откуда продолжать и до чего. */
  walks: ChatArchiveWalk[]
  /** История догружена до начала, что есть на сервере. */
  backfilled: boolean
  updatedAt: number
}

/** Проход истории назад: до уже сохранённого (`overlap`) или до начала (`start`). */
export interface ChatArchiveWalk {
  token: string
  until: 'overlap' | 'start'
}
