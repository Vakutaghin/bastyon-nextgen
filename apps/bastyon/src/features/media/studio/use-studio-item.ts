import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDateTimeFromString } from '@/helpers/common/date-formatter'
import { copyText } from '@/helpers/common/clipboard'
import { appToast } from '@/services/toast/app-toast'
import { useThumbnailFallback } from '@/composables/use-thumbnail-fallback'

import { formatCompact, formatStudioDate } from '@/features/media/studio-format'
import { videoShareLink } from './studio-share'
import { useShareToChat } from '@/composables/use-share-to-chat'
import type { ServerVideo } from './use-server-videos'

export function useStudioItem(props: { video: ServerVideo }) {
  const { t } = useI18n()

  const date = computed(() => formatStudioDate(props.video.time))
  // Превью не загрузилось (сервер выведен, сертификат просрочен) — ищем, как плеер.
  const { src: thumbSrc, onError: onThumbError } = useThumbnailFallback(
    () => props.video.thumbnailUrl,
    () => props.video.pointer
  )

  const metaLine = computed(() =>
    [
      date.value,
      props.video.views === null
        ? ''
        : t(
            'mediaStudio.viewsCount',
            { n: formatCompact(props.video.views) },
            // «1,2 тыс. просмотров», а не «просмотра»: слово — по сокращённому числу.
            props.video.views >= 1000 ? 1000 : props.video.views
          ),
    ]
      .filter(Boolean)
      .join(' · ')
  )

  /** Постов с роликом несколько — выбрать, какой открыть: дата и заголовок. */
  const postItems = computed(() =>
    props.video.posts.map((post) => ({
      key: post.txid,
      label: [post.time ? formatDateTimeFromString(post.time) : '', post.caption]
        .filter(Boolean)
        .join(' · '),
    }))
  )

  /** Ролик ещё обрабатывается — файлов на сервере нет, играть нечего. */
  const playable = computed(() => !props.video.processing)
  const thumbLabel = computed(() =>
    playable.value
      ? t(props.video.isAudio ? 'mediaStudio.listenNamed' : 'mediaStudio.watchNamed', {
          name: props.video.name,
        })
      : t('mediaStudio.openDetails', { name: props.video.name })
  )

  const shareLink = computed(() => videoShareLink(props.video))
  const { canShareToChat, shareToChat } = useShareToChat()

  async function copyLink(): Promise<void> {
    const link = shareLink.value
    if (!link) return
    if (await copyText(link.url)) {
      appToast.success({
        message: t(
          link.kind === 'post' ? 'mediaStudio.postLinkCopied' : 'mediaStudio.videoLinkCopied'
        ),
        description: link.url,
      })
    } else {
      appToast.error({ message: t('mediaStudio.copyLinkFailed') })
    }
  }

  return {
    t,
    date,
    thumbSrc,
    onThumbError,
    metaLine,
    postItems,
    playable,
    thumbLabel,
    shareLink,
    canShareToChat,
    shareToChat,
    copyLink,
  }
}
