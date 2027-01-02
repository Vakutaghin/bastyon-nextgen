// Просмотры ролика под постом — как в ленте старого клиента (глаз и число).
// Берутся из того же описания видеосервера, что плеер берёт для превью
// (кэш peertube-api), поэтому лишних запросов нет. У прямого эфира — сколько
// смотрят сейчас. Ноль и неизвестное число не показываем.

import { offlineQualities, type OfflineQuality } from '@/services/offline-video/offline-job'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatCount } from '@/features/media/studio-format'
import type { Post } from './post-card.types'
import { postAudios } from '@/helpers/content/post-audios'
import { localCopy } from '@/services/offline-video/offline-lookup'
import { getPeerTubeVideoInfo, parsePeerTubeUrl } from '@/helpers/api/peertube-url'

export function usePostViews(
  videoUrl: () => string | undefined,
  findInfo: typeof getPeerTubeVideoInfo = getPeerTubeVideoInfo,
  full: () => boolean = () => false
) {
  const count = ref<number | null>(null)
  const live = ref(false)
  const downloadQualities = shallowRef<OfflineQuality[]>([])
  watch(
    [videoUrl, full],
    async ([url, opened], _, onCleanup) => {
      count.value = null
      live.value = false
      downloadQualities.value = []
      if (!url) return
      const parsed = parsePeerTubeUrl(url)
      if (!parsed) return
      let disposed = false
      let timer: ReturnType<typeof setTimeout> | undefined
      onCleanup(() => {
        disposed = true
        clearTimeout(timer)
      })
      // Скачанный ролик открывается с диска, без запроса ради счетчика.
      if ((await localCopy(url)) || disposed) return

      const update = async () => {
        try {
          const info = await findInfo(parsed.host, parsed.videoId)
          if (disposed) return
          live.value = info.isLive === true
          // Качества берем из того же ответа, без дополнительных запросов в ленте.
          if (!live.value && (!info.state || info.state.id === 1))
            downloadQualities.value = offlineQualities(info)
              .filter((q) => q.height > 0)
              .reverse()
          const n = live.value ? info.viewers : info.views
          count.value = typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : null
        } catch {
          // Недоступный сервер не мешает открыть пост.
          if (!disposed) count.value = null
        }
        // Как в прежнем клиенте, опрашиваем только эфир в открытом посте.
        if (!disposed && opened && live.value) timer = setTimeout(update, 60_000)
      }
      await update()
    },
    { immediate: true }
  )
  return { count, live, downloadQualities }
}

export function usePostViewCounter(
  source: () => Post,
  blocked: () => boolean,
  full: () => boolean
) {
  const videoUrl = () => {
    const post = source()
    if (
      !post.videoUrl ||
      (post.type !== 'video' && post.type !== 'audio' && post.type !== 'stream')
    )
      return
    if (post.pending || post.txFailed || post.repostDeleted || blocked()) return
    // У каждой дорожки альбома свой счетчик.
    if (post.type === 'audio' && postAudios(post).length) return
    return post.videoUrl
  }
  const { t } = useI18n()
  const { count, live, downloadQualities } = usePostViews(videoUrl, getPeerTubeVideoInfo, full)
  const label = computed(() => {
    const n = count.value
    if (n === null) return ''
    const key = live.value
      ? 'media.watching'
      : source().type === 'audio'
        ? 'media.listens'
        : 'media.views'
    return t(key, { n: formatCount(n) }, n)
  })
  return { viewsCount: count, viewsLabel: label, viewsLive: live, downloadQualities }
}
