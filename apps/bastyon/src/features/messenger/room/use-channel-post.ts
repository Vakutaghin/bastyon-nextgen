import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatClock, formatDateTimeFromString } from '@/helpers/common/date-formatter'
import { getVideoPosterFromUrl } from '@/helpers/api/peertube-url'
import { usePostRestriction } from '@/features/posts/use-post-restriction'
import type { AdaptedPost } from '@/types/adapted-post'
import { postBodyText, postKind, postTime, postVideoEmbed } from '@/features/messenger/lib/channels'
export function useChannelPost(props: { post: AdaptedPost }) {
  /** Длиннее — «Читать полностью» в окне поста. */
  const TEXT_LIMIT = 600

  const { t } = useI18n()

  const restrictionOf = usePostRestriction()

  const kind = computed(() => postKind(props.post))

  const restriction = computed(
    () => restrictionOf(props.post.author?.address, props.post.settings?.f)?.reason ?? null
  )

  const repostLabel = computed<string>(() => {
    const name = props.post.repostAuthor?.name
    return name ? t('messenger.channel.repostFrom', { name }) : t('messenger.channel.kinds.repost')
  })

  /** Ссылка на ролик YouTube или Vimeo: его и так видно обложкой. */
  const VIDEO_LINK = /https?:\/\/\S*(?:youtube\.com|youtu\.be|vimeo\.com)\S*/gi

  const body = computed<string>(() => {
    const plain = postBodyText(props.post)
    return embed.value ? plain.replace(VIDEO_LINK, '').trim() : plain
  })
  const truncated = computed<boolean>(() => body.value.length > TEXT_LIMIT)
  const text = computed<string>(() =>
    truncated.value ? `${body.value.slice(0, TEXT_LIMIT).trimEnd()}…` : body.value
  )

  // --- Видео: свой ролик Bastyon (PeerTube) или YouTube и Vimeo по ссылке ---

  const embed = computed(() => postVideoEmbed(props.post))
  const isVideo = computed<boolean>(
    () =>
      ((props.post.type === 'video' || props.post.type === 'audio') && !!props.post.videoUrl) ||
      !!embed.value
  )

  // Обложка под Tor тоже приходит: адрес у PeerTube спрашиваем через Tor, а
  // картинку окно берёт через свою схему (tor-media-proxy).
  const peertubeCover = ref<string | null>(null)
  /**
   * Пропорции ролика: рамка обложки по ним, и вертикальный ролик не режется
   * до полосы 16:9. Неизвестны (YouTube, старый ролик) — рамка 16:9.
   */
  const coverAspect = ref<number | null>(null)
  watch(
    () => (embed.value ? undefined : props.post.videoUrl),
    async (url) => {
      peertubeCover.value = null
      coverAspect.value = null
      if (!url?.startsWith('peertube://')) return
      try {
        const poster = await getVideoPosterFromUrl(url)
        peertubeCover.value = poster.url
        if (props.post.type !== 'audio') coverAspect.value = poster.aspectRatio
      } catch {
        /* без обложки — тёмная рамка со значком */
      }
    },
    { immediate: true }
  )
  const coverStyle = computed<Record<string, string>>(() => {
    const style: Record<string, string> = {}
    if (coverAspect.value) style['--video-aspect'] = String(coverAspect.value)
    return style
  })

  const coverFailed = ref(false)
  const videoCover = computed<string | undefined>(() => {
    if (coverFailed.value) return undefined
    if (embed.value?.kind === 'youtube')
      return `https://i.ytimg.com/vi/${embed.value.id}/hqdefault.jpg`
    return peertubeCover.value || undefined
  })

  const clock = computed<string>(() => formatClock(postTime(props.post)))
  const fullDate = computed<string>(() => formatDateTimeFromString(props.post.timestamp))

  return {
    t,
    kind,
    restriction,
    repostLabel,
    truncated,
    text,
    embed,
    isVideo,
    coverAspect,
    coverStyle,
    coverFailed,
    videoCover,
    clock,
    fullDate,
  }
}
