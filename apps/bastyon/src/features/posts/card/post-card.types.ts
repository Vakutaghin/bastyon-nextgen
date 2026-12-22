// Канонические типы карточки поста (source of truth). Вынесено из post-card.vue
// (аудит крупных файлов 2026-08).

import type { PostAudio } from '@/helpers/content/post-audios'

export interface PostAuthor {
  name: string
  address: string
  avatar?: string | null
  reputation: number
  letter: string
  verified?: boolean
  subscribers_count?: number
  subscribes_count?: number
}

export interface Post {
  id?: string | number
  /** Хеш поста (share ID для upvote). */
  hash?: string
  /** ID транзакции (альтернатива hash). */
  txid?: string
  /** Оптимистичный пост: отправлен, ещё не в блокчейне (бейдж, без действий/комментов). */
  pending?: boolean
  /** Свой пост не попал в блок за час: пометка и «Убрать» (pending-posts-store). */
  txFailed?: boolean
  /** Отложенный свой пост ждёт своего времени (мс): пометка — с датой. */
  scheduledAt?: number
  author: PostAuthor
  title?: string
  content?: string
  timestamp: string
  likes?: number
  comments?: number
  shares?: number
  tags?: string[]
  type?: string
  category?: string
  images?: string[]
  ratingStars?: number
  scoreCnt?: number
  scoreSum?: number
  /** Оценка текущего пользователя. */
  myVal?: number
  /** URL видео в формате peertube://host/videoid. */
  videoUrl?: string
  /** Записи аудио-поста, когда их больше одной. */
  audios?: PostAudio[]
  /** Текст превью для статей. */
  preview?: string
  /** Язык поста (`l`): по нему нода собирает ленты, в том числе ленту бустов. */
  language?: string
  /** Настройки поста (`s`): видимость, маркер статьи, опрос `poll`. */
  settings?: { [key: string]: unknown }
  lastComment?: {
    id: string
    address: string
    authorName: string
    avatar: string | null
    time: number
    message: string
    /** Адреса картинок комментария. */
    images?: string[]
    children: number
    scoreUp: number
    scoreDown: number
    myScore?: number
    /** Автор поста заблокировал комментатора — превью свёрнуто, как в обсуждении. */
    blockedByPostAuthor?: boolean
    /** Репутация комментатора, если его профиль пришёл с лентой. */
    authorReputation?: number
  }
  /** txid оригинальной записи (если репост). */
  repost?: string
  /** Автор оригинальной записи. */
  repostAuthor?: {
    name: string
    address: string
    avatar?: string | null
  }
  /** Время публикации оригинала (unix sec). */
  repostOriginalTimestamp?: number
  /** Оригинал удалён. */
  repostDeleted?: boolean
  /** Видимость оригинала (`s.f`), см. helpers/content/post-visibility. */
  repostVisibility?: string
}
