import { beforeEach, afterEach, vi, expect, it } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { usePlaybackQueueStore } from '@/stores/playback-queue-store'
import { appInBackground } from './background-media-controller'
import { useNativeHandoff } from './native-handoff'

const m = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  pause: vi.fn(),
  play: vi.fn(),
  resolve: vi.fn(),
  resume: vi.fn(),
  audio: { currentSrc: 'https://example.test/a', currentTime: 12, volume: 0.6, muted: false },
  state: { playing: true, duration: 700 },
}))
vi.mock('./background-media-controller', async () => ({
  appInBackground: (await import('vue')).ref(false),
  isAndroidNative: true,
  watchAppState: vi.fn(),
}))
vi.mock('./audio-engine', () => ({
  audioElement: () => m.audio,
  audioState: m.state,
  currentNativeUrl: () => null,
  currentHlsUrl: () => null,
  pause: m.pause,
  play: m.play,
}))
vi.mock('./playback-rate', () => ({ playbackRate: { value: 1.5 } }))
vi.mock('@/plugins/background-media', () => ({
  BackgroundMedia: { playNative: m.start, stopNative: m.stop },
}))
vi.mock('@/helpers/api/peertube-url', () => ({ getVideoSourcesFromUrl: m.resolve }))

function track(id: string, type: 'audio' | 'video' = 'audio') {
  return {
    id,
    type,
    url: 'peertube://example.test/' + id,
    title: id,
    artist: 'A',
    address: 'P',
    cover: null,
    duration: 700,
  }
}
let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  vi.resetAllMocks()
  setActivePinia(createPinia())
  appInBackground.value = false
  m.state.playing = true
  m.start.mockResolvedValue(undefined)
  m.stop.mockResolvedValue({ active: true, index: 1, position: 36, isPlaying: false })
  m.resolve.mockImplementation(async (url: string) => ({
    progressiveUrl: url.replace('peertube', 'https'),
  }))
  scope = effectScope()
})
afterEach(() => scope.stop())
function setup(second: string) {
  const queue = usePlaybackQueueStore()
  queue.play([track('a'), track(second), track('video', 'video'), track('c')])
  scope.run(() => useNativeHandoff(queue, m.resume))
  appInBackground.value = true
  return queue
}
it('передает подряд идущие аудио до первого видео и возвращает позицию с паузой', async () => {
  setup('b')
  await flushPromises()
  expect(m.pause).toHaveBeenCalledOnce()
  expect(m.start).toHaveBeenCalledWith(
    expect.objectContaining({
      playbackSpeed: 1.5,
      volume: 0.6,
      position: 12,
      queue: [expect.objectContaining({ title: 'a' }), expect.objectContaining({ title: 'b' })],
    })
  )
  appInBackground.value = false
  await flushPromises()
  expect(m.resume).toHaveBeenCalledWith(1, 36, false)
})
it('не передает старый трек при смене очереди во время запроса адресов', async () => {
  let release!: () => void
  m.resolve.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ progressiveUrl: 'https://example.test/b2' })
      })
  )
  const queue = setup('b2')
  await nextTick()
  queue.next()
  release()
  await flushPromises()
  expect(m.start).not.toHaveBeenCalled()
  expect(m.pause).not.toHaveBeenCalled()
})
it('при паузе во время запроса адресов не запускает звук в фоне', async () => {
  setup('b3')
  await nextTick()
  m.state.playing = false
  await flushPromises()
  expect(m.start).not.toHaveBeenCalled()
})
it('не применяет запоздалое состояние ExoPlayer после выбора другой записи', async () => {
  const queue = setup('b4')
  await flushPromises()
  appInBackground.value = false
  await nextTick()
  queue.jump(3)
  await flushPromises()
  expect(m.resume).not.toHaveBeenCalled()
})
it('закрытие очереди во время передачи завершает нативное воспроизведение', async () => {
  setup('b5')
  await flushPromises()
  scope.stop()
  expect(m.stop).toHaveBeenCalledOnce()
  expect(m.resume).not.toHaveBeenCalled()
})
it('игнорирует несуществующий номер записи при возврате', async () => {
  m.stop.mockResolvedValue({ active: true, index: 2, position: 0, isPlaying: true })
  setup('b6')
  await flushPromises()
  appInBackground.value = false
  await flushPromises()
  expect(m.resume).not.toHaveBeenCalled()
})
it('при отказе нативного плеера возвращает звук браузеру', async () => {
  m.start.mockRejectedValue(new Error('Недоступно'))
  setup('b7')
  await flushPromises()
  expect(m.play).toHaveBeenCalledOnce()
})

it('передает таймер в ExoPlayer и снимает его при возврате с паузой', async () => {
  const { useSleepTimer } = await import('@/features/media/use-sleep-timer')
  const queue = usePlaybackQueueStore()
  queue.play([track('book')])
  const sleep = scope.run(() =>
    useSleepTimer(
      () => 12,
      () => [{ start: 60, raw: '1:00', label: 'Part' }],
      m.pause
    )
  )!
  sleep.set('chapter')
  scope.run(() => useNativeHandoff(queue, m.resume, sleep))
  appInBackground.value = true
  await flushPromises()
  expect(m.start).toHaveBeenCalledWith(expect.objectContaining({ sleepPositionMs: 60000 }))
  m.stop.mockResolvedValueOnce({
    active: true,
    position: 60,
    index: 0,
    isPlaying: false,
    slept: true,
  })
  appInBackground.value = false
  await flushPromises()
  expect(sleep.active.value).toBe(false)
  expect(m.resume).toHaveBeenCalledWith(0, 60, false)
})
