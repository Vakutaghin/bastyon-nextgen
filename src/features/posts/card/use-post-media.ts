// Медиа-производные карточки поста: главы из тайм-кодов, эмбеды YouTube и Vimeo (у поста
// со своими картинками или видео — карточкой ссылки), ссылка под карточку превью и перемотка
// плеера по тайм-коду. Владеет ref'ом плеера. Вынесено из post-card.vue (аудит
// крупных файлов 2026-08).
import { computed, ref } from 'vue'
import { getVideoEmbeds, isImageUrl, type VideoEmbed } from '@/helpers/common/video-embed-url'
import { createLinkRegex } from '@/helpers/common/text-formatter'
import { postAudios } from '@/helpers/content/post-audios'
import { editorjsToHtml } from '@/helpers/content/editorjs-parser'
import { safeDecode } from '@/helpers/content/safe-decode'
import { parseTimecodes, type Chapter } from '@/helpers/content/timecode-parser'
import type { Post } from './post-card.types'

/** Ссылка поста (`u`): старые посты хранят её целиком закодированной (`https%3A%2F%2F…`). */
function decodedUrl(value: string | undefined): string {
  const raw = (value || '').trim()
  return /^https?%3A/i.test(raw) ? safeDecode(raw) : raw
}

export interface PostPreview {
  url: string
  embed?: VideoEmbed
  fallback: boolean
}

export function usePostMedia(getPost: () => Post) {
  const videoPlayerRef = ref<{ seekTo?: (s: number) => void } | null>(null)

  /** Главы из тайм-кодов в описании (для video/audio постов). */
  const chapters = computed<Chapter[]>(() => {
    const post = getPost()
    const isMedia = (post.type === 'video' || post.type === 'audio') && !!post.videoUrl
    // Записей несколько — чей это тайм-код, неизвестно.
    if (!isMedia || postAudios(post).length) return []
    return parseTimecodes(post.content)
  })

  const previewItems = computed(() => {
    const post = getPost()
    const mediaPost = post.type === 'video' || post.type === 'audio'
    const hasAttachment = (mediaPost && !!post.videoUrl) || !!post.images?.length
    const urls: string[] = []
    for (const source of new Set([post.content, post.preview])) {
      if (!source) continue
      if (
        typeof source === 'string' &&
        !/[<&]/.test(source) &&
        !source.trimStart().startsWith('{') &&
        !source.trimStart().startsWith('[')
      ) {
        for (const [address] of source.matchAll(createLinkRegex())) {
          urls.push(/^www\./i.test(address) ? 'https://' + address : address)
        }
        continue
      }
      // Для разметки берём ссылки из текста, пропуская код, адреса картинок и метаданные.
      const template = document.createElement('template')
      template.innerHTML = editorjsToHtml(source)
      for (const link of template.content.querySelectorAll('a[href]')) {
        urls.push(link.getAttribute('href')!)
      }
    }
    if (!mediaPost && post.type !== 'article') urls.push(decodedUrl(post.videoUrl))

    const items = new Map<string, PostPreview>()
    for (const url of new Set(urls)) {
      if (!/^https?:\/\//i.test(url) || isImageUrl(url)) continue
      const embed = getVideoEmbeds(url)[0]
      const key = embed?.watchUrl ?? url
      if (!items.has(key)) {
        items.set(key, { url: key, embed: hasAttachment ? undefined : embed, fallback: !!embed })
      }
    }
    return [...items.values()]
  })

  /** Клик по тайм-коду в описании → плеер перематывает и запускает. */
  function handleSeekTimecode(seconds: number): void {
    const player = videoPlayerRef.value
    if (player && typeof player.seekTo === 'function') {
      player.seekTo(seconds)
    }
  }

  return {
    videoPlayerRef,
    chapters,
    previewItems,
    handleSeekTimecode,
  }
}

/** Правила одинаковы для ленты и открытого поста в обоих дизайнах. */
export function visiblePreviews(
  items: readonly PostPreview[],
  preferences: { embeddedVideo: boolean; linkPreviews: boolean },
  mediaBlocked: boolean
) {
  return items.filter((item) =>
    item.embed ? preferences.embeddedVideo || mediaBlocked : preferences.linkPreviews
  )
}
