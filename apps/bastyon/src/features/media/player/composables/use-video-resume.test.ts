import { describe, it, expect, vi, beforeEach } from 'vitest'
import { defineComponent, h, nextTick, ref, type Ref } from 'vue'
import { mount } from '@vue/test-utils'

import type { ElementRefValue } from './utils'

const api = vi.hoisted(() => ({
  get: vi.fn(),
  save: vi.fn(() => Promise.resolve()),
  clear: vi.fn(() => Promise.resolve()),
}))
vi.mock('@/db/apis/video-progress-api', () => ({ videoProgressAPI: api }))

import { useVideoResume } from './use-video-resume'

const VIDEO_URL = 'https://cdn.example.org/videos/clip.mp4'

function mountResume(videoElement: Ref<ElementRefValue>, videoUrl = () => VIDEO_URL) {
  return mount(
    defineComponent({
      setup() {
        useVideoResume({ videoElement, videoUrl })
        return () => h('div')
      },
    })
  )
}

function videoOfDuration(duration: number): HTMLVideoElement {
  const video = document.createElement('video')
  Object.defineProperty(video, 'duration', { value: duration })
  return video
}

describe('useVideoResume', () => {
  beforeEach(() => {
    api.get.mockReset()
  })

  it('слушает сам <video>, а не styled-обёртку, которую Vue кладёт в ref', async () => {
    api.get.mockResolvedValue(null)
    const video = document.createElement('video')
    const listen = vi.spyOn(video, 'addEventListener')
    const elementRef = ref<ElementRefValue>(null)
    mountResume(elementRef)

    elementRef.value = { $el: video }
    await nextTick()

    expect(listen.mock.calls.map(([event]) => event)).toEqual([
      'loadedmetadata',
      'timeupdate',
      'pause',
      'ended',
    ])
  })

  it('продолжает ролик с сохранённой позиции', async () => {
    api.get.mockResolvedValue({ position: 300, duration: 600 })
    const video = videoOfDuration(600)
    const elementRef = ref<ElementRefValue>(null)
    mountResume(elementRef)

    elementRef.value = { $el: video }
    await nextTick()
    video.dispatchEvent(new Event('loadedmetadata'))
    await vi.waitFor(() => expect(video.currentTime).toBe(300))
    expect(api.get).toHaveBeenCalledWith('cdn.example.org/videos/clip.mp4')
  })

  it('снимает слушатели при размонтировании', async () => {
    api.get.mockResolvedValue(null)
    const video = document.createElement('video')
    const unlisten = vi.spyOn(video, 'removeEventListener')
    const elementRef = ref<ElementRefValue>({ $el: video })
    const wrapper = mountResume(elementRef)
    await nextTick()

    wrapper.unmount()

    expect(unlisten).toHaveBeenCalledTimes(4)
  })

  it.each(['seek', 'replace', 'unmount'])(
    'поздняя позиция из базы игнорируется после %s',
    async (action) => {
      let resolve!: (saved: { position: number }) => void
      api.get.mockReturnValueOnce(
        new Promise((done) => {
          resolve = done
        })
      )
      const video = videoOfDuration(600)
      const url = ref(VIDEO_URL)
      const wrapper = mountResume(ref(video), () => url.value)
      video.dispatchEvent(new Event('loadedmetadata'))
      if (action === 'replace') url.value = 'https://cdn.example.org/videos/second.mp4'
      if (action === 'unmount') wrapper.unmount()
      if (action === 'seek') video.currentTime = 42
      await nextTick()
      resolve({ position: 300 })
      await nextTick()
      expect(video.currentTime).toBe(action === 'seek' ? 42 : 0)
      if (action !== 'unmount') wrapper.unmount()
    }
  )
})

it('длинное аудио использует место мини-плеера и не затирает новую остановку при закрытии карточки', async () => {
  const { rememberPosition, savedPosition } = await import('@/services/media/audio-positions')
  const video = videoOfDuration(180000)
  const owner = 'listener'
  const id = 'chapter'
  rememberPosition(owner, id, 95000, video.duration)
  const wrapper = mount(
    defineComponent({
      setup() {
        useVideoResume({
          videoElement: ref(video),
          videoUrl: () => VIDEO_URL,
          owner: () => owner,
          audioId: () => id,
        })
        return () => h('div')
      },
    })
  )
  video.dispatchEvent(new Event('loadedmetadata'))
  expect(video.currentTime).toBe(95000)
  video.dispatchEvent(new Event('play'))
  video.currentTime = 97000
  video.dispatchEvent(new Event('pause'))
  expect(savedPosition(owner, id)).toBe(97000)
  rememberPosition(owner, id, 98000, video.duration)
  wrapper.unmount()
  expect(savedPosition(owner, id)).toBe(98000)
  localStorage.clear()
})
