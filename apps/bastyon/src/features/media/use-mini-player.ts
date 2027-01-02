// Связка очереди проигрывания (playback-queue-store) и звука (audio-engine):
// выбрали трек — он загружается и играет с места, где остановились; доиграл —
// следующий; кнопки системного плеера листают очередь.

import { useSleepTimer } from './use-sleep-timer'
import { computed, shallowRef, watch, ref, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { queuePostId } from '@/stores/playback-queue-store'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useAuthStore } from '@/blockchain'
import { usePlayback } from '@/composables/use-playback'
import * as engine from '@/services/media/audio-engine'
import { rememberPart, rememberPosition, savedPosition } from '@/services/media/audio-positions'
import { useVideoViews } from '@/features/media/player/composables/use-video-views'
import { fetchMediaInfo } from '@/services/media/media-info'
import { prefetchStreams, useNativeHandoff } from '@/services/media/native-handoff'

/** «Назад» в начале трека — предыдущий, дальше — к началу этого. */
const RESTART_AFTER = 3

/** Страница снова видна: `play()` в ещё скрытой странице Chromium тут же гасит. */
function whenVisible(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !document.hidden) return resolve()
    const onChange = (): void => {
      if (document.hidden) return
      document.removeEventListener('visibilitychange', onChange)
      resolve()
    }
    document.addEventListener('visibilitychange', onChange, { signal })
  })
}

export function useMiniPlayer() {
  const { t } = useI18n()
  const router = useRouter()
  const state = engine.audioState
  const { queue, next, previous, jump } = usePlayback()
  const authStore = useAuthStore()
  const owner = (): string | null => authStore.getUserAddress || null

  const current = computed(() => queue.current)
  const visible = computed(() => current.value?.type === 'audio')

  const parts = computed(() => {
    const postId = current.value?.postId
    if (!postId) return []
    return queue.items.flatMap((item, index) =>
      item.postId === postId
        ? [{ index, id: item.id, title: item.title, duration: item.duration }]
        : []
    )
  })
  const sleep = useSleepTimer(
    () => state.position,
    () => current.value?.chapters ?? [],
    () => engine.pause()
  )
  function seekTime(seconds: number) {
    engine.seek(seconds)
    lastPosition = null
    savePosition()
    void engine.play()
  }
  let listener = new AbortController()
  // Остановленный мини-плеер не должен затирать более свежую позицию из ленты.
  let lastPosition: number | null = null
  function savePosition(account = owner()) {
    if (!state.itemId || lastPosition === state.position) return
    rememberPosition(account, state.itemId, state.position, state.duration)
    lastPosition = state.position
  }
  watch(
    () => state.playing,
    (playing) => {
      if (playing) lastPosition = null
      else savePosition()
    },
    { flush: 'post' }
  )
  function saveOnHide() {
    savePosition()
  }
  engine.setAudioHooks({
    onStop: close,
    onEnded: () => {
      const item = queue.current
      if (sleep.ended()) return
      if (next(true)) return
      // Последняя глава: в следующий раз книга начнётся сначала.
      if (item?.postId) rememberPart(owner(), item.postId, null)
      engine.pause()
    },
    onNext: () => void next(),
    onPrevious: () => back(),
    onProgress: (id, position, duration) => rememberPosition(owner(), id, position, duration),
    hasQueue: () => queue.hasNext || queue.hasPrevious,
  })

  // Прослушивания для видеосервера — как у плеера под постом.
  const element = shallowRef<HTMLAudioElement | null>(null)
  useVideoViews({
    videoElement: element,
    videoUrl: () => (current.value?.type === 'audio' ? current.value.url : ''),
  })

  /** Название очереди ведёт на сам плейлист (коллекцию, список, раздел). */
  function openSource(): void {
    const path = queue.source?.path
    listOpen.value = false
    if (path) void router.push(path)
  }

  const listOpen = ref(false)
  const { imageBlocked } = useTorMedia()
  const cover = computed(() => (imageBlocked.value ? null : safeHttpImageUrl(current.value?.cover)))
  const coverFailed = ref(false)
  watch(cover, () => (coverFailed.value = false))

  const duration = computed(() => state.duration || current.value?.duration || 0)
  const progressPercent = computed(() =>
    duration.value ? Math.round(Math.min(100, (state.position / duration.value) * 100)) : 0
  )

  const repeatLabel = computed(() =>
    queue.repeat === 'one'
      ? t('media.repeatOne')
      : queue.repeat === 'all'
        ? t('media.repeatAll')
        : t('media.repeatOff')
  )

  function onSeek(e: Event): void {
    engine.seek(Number((e.target as HTMLInputElement).value))
  }

  function openPost(): void {
    listOpen.value = false
    if (!current.value) return
    void router.push({ name: 'post', params: { txid: queuePostId(current.value) } })
  }

  // Выбран трек (тот же заново — тоже: растёт generation).
  watch(
    [() => queue.generation, () => queue.active],
    () => {
      listener.abort()
      listener = new AbortController()
      const item = queue.current
      const resume = item?.type === 'audio' ? queue.takeNativeStart() : null
      if (!resume) savePosition()
      if (sleep.boundary.value !== null && !resume) sleep.cancel()
      if (!item || item.type !== 'audio') {
        sleep.cancel()
        listOpen.value = false
        if (state.itemId) engine.stop()
        return
      }
      const returned = resume !== null
      const start = resume ?? { position: savedPosition(owner(), item.id) ?? 0, play: true }
      const waitForScreen = start.play && document.hidden && returned
      lastPosition = returned ? null : start.position
      void engine.load(item, start.position, start.play && !waitForScreen)
      if (waitForScreen) playWhenVisible()
      if (returned) savePosition()
      element.value = engine.audioElement()
      if (item.postId) rememberPart(owner(), item.postId, item.id)
      prefetchStreams(queue.upcoming)
      // Длительность и обложка для строки очереди — если плейлист их не знал.
      if (item.duration === null || !item.cover) {
        void fetchMediaInfo([item.url]).then((infos) => {
          const info = infos.get(item.url)
          if (info) {
            queue.patch(item.id, {
              duration: item.duration ?? info.duration,
              cover: item.cover ?? info.thumbnail,
            })
          }
        })
      }
    },
    { immediate: true }
  )

  function playWhenVisible() {
    const signal = listener.signal
    void whenVisible(signal).then(() => {
      if (!signal.aborted) void engine.play()
    })
  }

  // Android: свернули — очередь играет ExoPlayer, вернулись — продолжаем здесь.
  useNativeHandoff(
    queue,
    (advanced, position, playing) => {
      if (advanced > 0) {
        // Возвращаемся уже на другой главе. Старую не возобновляем с места сворачивания.
        const finished = [queue.current, ...queue.upcoming.slice(0, advanced - 1)]
        for (const item of finished) {
          if (item) rememberPosition(owner(), item.id, 0, item.duration ?? 0)
        }
        queue.goTo(queue.position + advanced, { position, play: playing })
        return
      }
      engine.seek(position)
      savePosition()
      if (playing) playWhenVisible()
    },
    sleep
  )

  function back(): void {
    if (engine.audioState.position > RESTART_AFTER || !previous()) engine.seek(0)
  }

  function close(): void {
    listener.abort()
    savePosition()
    engine.stop()
    queue.clear()
    listOpen.value = false
  }

  // Позиция принадлежит прежнему аккаунту. Сохраняем ее до сброса оболочки
  // и размонтирования плеера, даже если адрес и accountEpoch изменились вместе.
  watch(
    owner,
    (_now, before) => {
      if (!before) return
      if (state.itemId) {
        savePosition(before)
        engine.stop()
      }
      // У активного видеопоста нет audioState.itemId, но очередь тоже принадлежит аккаунту.
      queue.clear()
    },
    { flush: 'sync' }
  )
  window.addEventListener('pagehide', saveOnHide)
  onScopeDispose(() => {
    window.removeEventListener('pagehide', saveOnHide)
    listener.abort()
    savePosition()
    engine.disposeAudioEngine()
    queue.clear()
  })

  return {
    queue,
    current,
    visible,
    state,
    sleep,
    seekTime,
    parts,
    toggle: engine.toggle,
    next: () => void next(),
    back,
    jump,
    close,
    openPost,
    openSource,
    listOpen,
    cover,
    coverFailed,
    duration,
    progressPercent,
    repeatLabel,
    onSeek,
    acceptTorBypass: engine.acceptTorBypass,
  }
}
