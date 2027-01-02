/**
 * Продолжение просмотра с того места, где остановились.
 *
 * Позиция привязана к самому ролику (стабильная часть ссылки), а не к посту:
 * один и тот же ролик, открытый из ленты и со страницы поста, продолжится
 * одинаково. Хранится локально, на устройстве.
 *
 * Слушатели вешаются здесь и снимаются при размонтировании: плеер уже умел
 * накапливать слушатели при быстром переключении роликов (S26), повторять это
 * не хочется.
 */

import { onBeforeUnmount, watch, type Ref } from 'vue'

import { MIN_DURATION, rememberPosition, savedPosition } from '@/services/media/audio-positions'
import { videoProgressAPI } from '@/db/apis/video-progress-api'
import {
  resumePosition,
  shouldSavePosition,
  videoProgressKey,
} from '@/helpers/common/video-progress'
import { logger } from '@/services/logger'
import { resolveVideoElement, type ElementRefValue } from './utils'

const log = logger.scope('[video-resume]')

/** Реже писать смысла нет: позиция нужна с точностью до нескольких секунд. */
const SAVE_INTERVAL_MS = 5000

interface Options {
  /** ref на `<video>` или на styled-обёртку, у которой элемент лежит в `$el`. */
  videoElement: Ref<ElementRefValue>
  /** Текущая ссылка на ролик (меняется при переключении качества/поста). */
  videoUrl: () => string
  audioId?: () => string
  owner?: () => string | null
}

export function useVideoResume({ videoElement, videoUrl, audioId, owner }: Options) {
  let detach: (() => void) | null = null
  /** Ключ ролика, к которому относятся слушатели прямо сейчас. */
  let key: string | null = null
  /** Позицию восстанавливаем один раз на ролик, иначе перемотка отменялась бы. */
  let generation = 0
  let restored = false
  let lastSavedAt = 0
  let track = ''
  let account: string | null = null
  let played = false
  function shared(video: HTMLVideoElement) {
    return track && video.duration >= MIN_DURATION
  }

  function save(video: HTMLVideoElement, force = false): void {
    if (!key) return
    const now = Date.now()
    if (!force && now - lastSavedAt < SAVE_INTERVAL_MS) return
    lastSavedAt = now
    if (shared(video)) {
      // Старая карточка, оставшаяся на паузе, не должна затереть место мини-плеера.
      if (played && Number.isFinite(video.currentTime))
        rememberPosition(account, track, video.currentTime, video.duration)
      if (video.paused) played = false
      return
    }
    if (!shouldSavePosition(video.currentTime, video.duration)) return
    void videoProgressAPI.save(key, video.currentTime, video.duration).catch((e) => {
      log.debug('save failed', e)
    })
  }

  async function restore(video: HTMLVideoElement): Promise<void> {
    if (!key || restored) return
    restored = true
    if (shared(video)) {
      const at = savedPosition(account, track)
      if (at !== null && at < video.duration && video.currentTime <= 1) video.currentTime = at
      return
    }
    const request = generation
    const saved = await videoProgressAPI.get(key).catch((e) => {
      log.debug('restore failed', e)
      return null
    })
    // Позиция из базы не должна отменять перемотку или переход к другой записи.
    if (!saved || generation !== request || video.currentTime > 1) return
    const target = resumePosition(saved.position, video.duration)
    if (target === null) return
    try {
      video.currentTime = target
    } catch (e) {
      log.debug('seek failed', e)
    }
  }

  function attach(video: HTMLVideoElement): void {
    const onLoadedMetadata = (): void => void restore(video)
    const onTimeUpdate = (): void => {
      if (!video.paused) played = true
      save(video)
    }
    const onPause = (): void => save(video, true)
    // Досмотрел — продолжать нечего, иначе повтор начинался бы с конца.
    const onEnded = (): void => {
      if (shared(video)) rememberPosition(account, track, 0, video.duration)
      else if (key) void videoProgressAPI.clear(key)
    }

    const handlers: [string, EventListener][] = [
      ['loadedmetadata', onLoadedMetadata],
      ['timeupdate', onTimeUpdate],
      ['pause', onPause],
      ['ended', onEnded],
    ]
    if (track)
      handlers.push([
        'play',
        () => {
          played = true
        },
      ])
    for (const [event, handler] of handlers) video.addEventListener(event, handler)

    detach = () => {
      generation++
      save(video, true)
      for (const [event, handler] of handlers) video.removeEventListener(event, handler)
      detach = null
    }

    // Метаданные могли приехать до подписки (кэш, быстрый ответ).
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) void restore(video)
  }

  watch(
    [videoElement, () => videoUrl(), () => audioId?.(), () => owner?.()] as const,
    ([, url]) => {
      detach?.()
      track = audioId?.() ?? ''
      account = owner?.() ?? null
      played = false
      key = videoProgressKey(url)
      restored = false
      lastSavedAt = 0
      // В ref плеера лежит инстанс styled-компонента, а не сам <video>. Раньше
      // слушатели вешались прямо на него и падали: продолжение с места не
      // работало, а на каждом ролике всплывал тост с ошибкой.
      const video = resolveVideoElement(videoElement)
      if (video && key) attach(video)
    },
    { immediate: true }
  )

  onBeforeUnmount(() => detach?.())

  function cancelRestore(): void {
    generation++
    restored = true
  }

  return { detachResumeListeners: () => detach?.(), cancelRestore }
}
