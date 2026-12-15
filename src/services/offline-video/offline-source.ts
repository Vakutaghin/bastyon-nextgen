// Пост → что скачивать и что показать без сети: ссылка на ролик, название,
// автор, описание. Карточка ленты и AdaptedPost подходят оба.

import { postAudios, type PostAudio } from '@/helpers/content/post-audios'
import { mediaTitle } from '@/services/media/media-post'
import { cachedMediaInfo } from '@/services/media/media-info'
import { userAvatar, userName } from '@/services/user-names'
import type { OfflineSource } from './offline-job'

/** Поля поста, нужные для скачанного: карточка ленты и AdaptedPost подходят оба. */
export interface OfflinePostLike {
  type?: string
  videoUrl?: string
  audios?: PostAudio[]
  settings?: { audios?: unknown; [key: string]: unknown }
  txid?: string
  hash?: string
  id?: string | number
  title?: string
  content?: string
  author?: { address?: string; name?: string; avatar?: string | null }
}

export function canDownloadPost(post: OfflinePostLike): boolean {
  return (
    (post.type === 'video' || post.type === 'audio') &&
    !!post.videoUrl?.startsWith('peertube://') &&
    !post.videoUrl.endsWith('/stream')
  )
}

/** Что известно о посте — для показа скачанного без сети. */
export function offlineSourceFromPost(post: OfflinePostLike): OfflineSource | null {
  const url = post.videoUrl
  const kind = post.type === 'video' || post.type === 'audio' ? post.type : null
  if (!kind || !url || !canDownloadPost(post)) return null
  const address = post.author?.address ?? ''
  const avatar = address ? userAvatar(address, post.author?.avatar) : null
  return {
    peertubeUrl: url,
    kind,
    postId: String(post.txid || post.hash || post.id || '') || undefined,
    title: mediaTitle({ title: post.title ?? '', content: post.content ?? '' }),
    description: post.content || undefined,
    author: { address, name: userName(address, post.author?.name), avatarUrl: avatar },
    duration: cachedMediaInfo(url)?.duration ?? undefined,
  }
}

/** Всё, что скачивать у поста: ролик или трек, а у аудиокниги — каждая запись. */
export function offlineSourcesFromPost(post: OfflinePostLike): OfflineSource[] {
  const source = offlineSourceFromPost(post)
  if (!source) return []
  const audios = postAudios(post)
  if (!audios.length) return [source]
  return audios.map((audio, index) => ({
    ...source,
    peertubeUrl: audio.url,
    title: audio.title || `${source.title} · ${index + 1}`,
    duration: audio.duration ?? cachedMediaInfo(audio.url)?.duration ?? undefined,
  }))
}
