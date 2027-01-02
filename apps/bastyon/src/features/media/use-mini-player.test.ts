import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { beforeEach, afterEach, vi, expect, it } from 'vitest'
import { i18n } from '@/i18n'
import { usePlaybackQueueStore, type QueueItem } from '@/stores/playback-queue-store'
import { savedPosition, savedPart, rememberPosition } from '@/services/media/audio-positions'
import { useMiniPlayer } from './use-mini-player'
import type { AudioEngineHooks } from '@/services/media/audio-engine'

const m = vi.hoisted(() => ({
  native: vi.fn(),
  hooks: vi.fn(),
  load: vi.fn(),
  play: vi.fn(),
  stop: vi.fn(),
  dispose: vi.fn(),
  auth: { getUserAddress: 'P1' },
  state: { itemId: null as string | null, position: 0, duration: 900 },
}))
vi.mock('@/blockchain', () => ({ useAuthStore: () => m.auth }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/services/media/media-info', () => ({ fetchMediaInfo: async () => new Map() }))
vi.mock('@/services/media/native-handoff', () => ({
  useNativeHandoff: m.native,
  prefetchStreams: vi.fn(),
}))
vi.mock('@/services/media/audio-engine', () => ({
  audioState: m.state,
  load: m.load,
  play: m.play,
  stop: m.stop,
  disposeAudioEngine: m.dispose,
  toggle: vi.fn(),
  pause: vi.fn(),
  seek: (position: number) => {
    m.state.position = position
  },
  setAudioHooks: m.hooks,
  audioElement: () => null,
  acceptTorBypass: vi.fn(),
}))
vi.mock('./player/composables/use-video-views', () => ({ useVideoViews: vi.fn() }))

const chapter = (n: number): QueueItem => ({
  id: 'book#' + n,
  postId: 'book',
  type: 'audio',
  url: 'peertube://example.test/' + n + '/audio',
  title: 'Track ' + n,
  artist: '',
  address: 'PA',
  cover: null,
  duration: 900,
})
const root = defineComponent({
  setup() {
    useMiniPlayer()
    return () => h('div')
  },
})
function setup() {
  const q = usePlaybackQueueStore()
  q.play([chapter(1), chapter(2), chapter(3)])
  const wrapper = mount(root, { global: { plugins: [i18n] } })
  const hooks = m.hooks.mock.calls[0]![0] as AudioEngineHooks
  const resume = m.native.mock.calls[0]![1] as (
    advanced: number,
    seconds: number,
    playing: boolean
  ) => void
  return { wrapper, q, hooks, resume }
}
beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  m.auth = reactive({ getUserAddress: 'P1' })
  Object.assign(m.state, { position: 0, itemId: null })
  m.load.mockImplementation((item: QueueItem, position: number) =>
    Object.assign(m.state, { itemId: item.id, position })
  )
  m.stop.mockImplementation(() => {
    m.state.itemId = null
  })
})
afterEach(() => vi.restoreAllMocks())

it('подхватывает очередь при отложенном монтаже и сохраняет перемотку до следующего тика', async () => {
  const { wrapper, q, hooks } = setup()
  expect(m.load).toHaveBeenCalledWith(chapter(1), 0, true)
  m.state.position = 48
  hooks.onNext()
  await nextTick()
  expect(savedPosition('P1', 'book#1')).toBe(48)
  hooks.onPrevious()
  await nextTick()
  expect(m.load).toHaveBeenLastCalledWith(chapter(1), 48, true)
  hooks.onStop?.()
  expect(q.active).toBe(false)
  expect(m.stop).toHaveBeenCalled()
  wrapper.unmount()
})

it('сохраняет новую главу и позицию после возврата из фона с паузой', async () => {
  const { wrapper, q, resume } = setup()
  rememberPosition('P1', 'book#1', 120, 900)
  resume(2, 315, false)
  await nextTick()
  expect(q.currentIndex).toBe(2)
  expect(m.load).toHaveBeenLastCalledWith(chapter(3), 315, false)
  expect(savedPosition('P1', 'book#1')).toBeNull()
  expect(savedPosition('P1', 'book#3')).toBe(315)
  expect(savedPart('P1', 'book')).toBe('book#3')
  wrapper.unmount()
})

it('запоздалый visibilitychange не включает другую запись', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  const { wrapper, q, resume } = setup()
  resume(0, 90, true)
  q.next()
  await nextTick()
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(m.play).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('новая глава после фона ждет видимости документа', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  const { wrapper, resume } = setup()
  resume(1, 45, true)
  await nextTick()
  expect(m.load).toHaveBeenLastCalledWith(chapter(2), 45, false)
  expect(m.play).not.toHaveBeenCalled()
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(m.play).toHaveBeenCalledOnce()
  wrapper.unmount()
})

it('при смене аккаунта очищает очередь и сохраняет позицию только старому владельцу', async () => {
  const { wrapper, q } = setup()
  m.state.position = 71
  m.auth.getUserAddress = 'P2'
  wrapper.unmount()
  await nextTick()
  expect(q.active).toBe(false)
  expect(savedPosition('P1', 'book#1')).toBe(71)
  expect(savedPosition('P2', 'book#1')).toBeNull()
})

it('запоминает перемотку перед перезагрузкой и не переносит очередь во встройку', () => {
  const { wrapper, q } = setup()
  m.state.position = 131
  window.dispatchEvent(new Event('pagehide'))
  expect(savedPosition('P1', 'book#1')).toBe(131)
  wrapper.unmount()
  expect(q.active).toBe(false)
  expect(m.dispose).toHaveBeenCalledOnce()
})

it('при выходе во время видео не оставляет другому аккаунту список записей', async () => {
  const { wrapper, q } = setup()
  q.play([{ ...chapter(1), type: 'video', id: 'film', url: 'peertube://video.test/film' }])
  await nextTick()
  expect(m.state.itemId).toBeNull()
  expect(q.active).toBe(true)
  m.auth.getUserAddress = ''
  await nextTick()
  expect(q.items).toEqual([])
  wrapper.unmount()
})

it('переход с видео на музыку в фоне сохраняет паузу и позицию', async () => {
  const { wrapper, q } = setup()
  q.play([{ ...chapter(1), type: 'video' }, chapter(2)])
  await nextTick()
  q.goTo(1, { position: 12, play: false })
  await nextTick()
  expect(m.load).toHaveBeenLastCalledWith(chapter(2), 12, false)
  q.jump(1)
  await nextTick()
  expect(m.load).toHaveBeenLastCalledWith(chapter(2), expect.any(Number), true)
  wrapper.unmount()
})
