// Ролик из очереди (плейлист, «Сохранённые» на странице поста) на Android.
// Свёрнутое приложение следующий ролик само не включит: страница в фоне
// стоит, `ended` не приходит. Поэтому, пока ролик играет, адреса следующих
// разрешаются заранее; свернули — ExoPlayer получает и их и переключает сам
// (звук, с выключенным экраном); вернулись — открываем ролик, на котором он
// остановился, с того же места.

import { watch } from 'vue'
import type { BackgroundMediaQueueItem } from '@/plugins/background-media'
import { usePlayback } from '@/composables/use-playback'
import { prefetchStreams, resolvedTail } from '@/services/media/native-handoff'
import { videoProgressAPI } from '@/db/apis/video-progress-api'
import { videoProgressKey } from '@/helpers/common/video-progress'
import { isAndroidNative } from '@/services/media/background-media-controller'

/** Сколько следующих роликов разрешать заранее — столько уйдёт в ExoPlayer. */
export const QUEUE_PREFETCH = 10

export function useQueueHandoff(videoUrl: () => string) {
  const { queue, openCurrent } = usePlayback()
  /** Этот плеер играет текущий ролик очереди. */
  const isCurrent = (): boolean => !!videoUrl() && queue.current?.url === videoUrl()

  if (isAndroidNative) {
    watch(
      () => (isCurrent() ? queue.generation : null),
      (generation) => {
        if (generation !== null) prefetchStreams(queue.upcoming, QUEUE_PREFETCH)
      },
      { immediate: true }
    )
  }

  let sent:
    | { generation: number; position: number; tail: { id: string; url: string }[] }
    | undefined
  const queueTail = (): BackgroundMediaQueueItem[] => {
    const tail = isCurrent() ? resolvedTail(queue.upcoming, QUEUE_PREFETCH) : []
    sent = {
      generation: queue.generation,
      position: queue.position,
      tail: queue.upcoming.slice(0, tail.length).map(({ id, url }) => ({ id, url })),
    }
    return tail
  }

  const onNativeAdvanced = (advanced: number, position: number, playing: boolean): void => {
    const snapshot = sent
    sent = undefined
    if (
      !snapshot ||
      !isCurrent() ||
      queue.generation !== snapshot.generation ||
      queue.position !== snapshot.position ||
      !Number.isFinite(position) ||
      position < 0 ||
      !Number.isInteger(advanced) ||
      advanced < 1 ||
      advanced > snapshot.tail.length
    )
      return
    const target = snapshot.tail[advanced - 1]!
    const next = queue.upcoming[advanced - 1]
    if (next?.id !== target.id || next.url !== target.url) return
    queue.goTo(snapshot.position + advanced, { position, play: playing })
    const item = queue.current
    if (item?.id !== target.id || item.url !== target.url || item.type !== 'video') return
    // История остается для повторного открытия. Текущий переход не ждет записи в БД.
    const key = videoProgressKey(item.url)
    if (key && position > 0) void videoProgressAPI.save(key, position, item.duration ?? 0)
    openCurrent()
  }

  return { queueTail, onNativeAdvanced }
}
