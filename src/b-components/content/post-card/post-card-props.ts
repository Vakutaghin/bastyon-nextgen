import type { Post, PostAuthor } from '@/features/posts/card/post-card.types'

export interface PostCardProps {
  post: Post
  /** Максимальная длина текста до сворачивания (символов). */
  maxLength?: number
  /** Максимальное количество блоков до сворачивания. */
  maxBlocks?: number
  /** Показывать ли текст полностью (отключает сворачивание). */
  showFull?: boolean
  authorOverride?: PostAuthor | null
  /** Deep-link: проскроллить/подсветить указанный комментарий (#40/#41). */
  targetCommentId?: string
  /** Deep-link: корневой коммент ветки, если цель — ответ. */
  targetParentId?: string
  /** Deep-link: сразу открыть форму ответа на этот комментарий. */
  targetReply?: boolean
  /** Показывать метку «Продвигаемое» (буст, вплетённый в ленту). */
  boosted?: boolean
  /** Метка «Закреплено»: пост первым в профиле автора. */
  pinned?: boolean
  /** Сразу запустить ролик: окно поста открыли нажатием на видео. */
  autoplayVideo?: boolean
  /** Карточка в окне поста (post-modal), а не в ленте или на странице. */
  inModal?: boolean
  /**
   * Карточка в ленте (главная, профиль, поиск, разделы постами): ролик,
   * ушедший с экрана, встаёт на паузу. В отдельном посте, окне поста и
   * плейлисте — нет.
   */
  inFeed?: boolean
}
