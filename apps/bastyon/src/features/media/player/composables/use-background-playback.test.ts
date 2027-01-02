// Android: свернули приложение с играющим роликом — звук уходит в нативный
// плеер службы (WebView видео в фоне не играет); вернулись — видео продолжает
// с его места. Свернули на паузе — звук сам не включается, только «пуском»
// из уведомления.

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

const m = vi.hoisted(() => ({
  handle: null as null | Record<string, (arg?: number) => void>,
  owner: '',
  playNative: vi.fn(async () => {}),
  stopNative: vi.fn(async () => ({ active: true, position: 95, isPlaying: true })),
}))

vi.mock('@/plugins/background-media', () => ({
  BackgroundMedia: { playNative: m.playNative, stopNative: m.stopNative },
}))
vi.mock('@/services/media/background-media-controller', async () => {
  const { ref } = await import('vue')
  return {
    appInBackground: ref(false),
    isAndroidNative: true,
    watchAppState: vi.fn(),
    backgroundMediaController: {
      claim: vi.fn(async (id: string, handle: Record<string, (arg?: number) => void>) => {
        m.owner = id
        m.handle = handle
      }),
      owns: (id: string) => m.owner === id,
      update: vi.fn(),
      release: vi.fn(),
    },
  }
})

import {
  appInBackground,
  backgroundMediaController,
} from '@/services/media/background-media-controller'
import { useBackgroundPlayback } from './use-background-playback'

let hidden = false

describe('useBackgroundPlayback: звук в фоне на Android', () => {
  const video = document.createElement('video')
  const isPlaying = ref(false)

  beforeEach(() => {
    hidden = false
    Object.defineProperty(document, 'hidden', { get: () => hidden, configurable: true })
    Object.defineProperty(video, 'currentSrc', {
      value: 'https://pt.example/v.mp4',
      configurable: true,
    })
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    m.playNative.mockClear()
    m.stopNative.mockClear()
    m.owner = ''
    appInBackground.value = false
    isPlaying.value = false
    video.currentTime = 30
  })
  afterEach(() => vi.restoreAllMocks())

  function mountPlayer(extra: Partial<Parameters<typeof useBackgroundPlayback>[0]> = {}) {
    return mount(
      defineComponent({
        setup() {
          useBackgroundPlayback({
            playerId: ref('p1'),
            videoElement: ref(video),
            hls: ref(null),
            isPlaying,
            isAudio: ref(false),
            getMetadata: () => ({ title: 'Ролик' }),
            ...extra,
          })
          return () => h('div')
        },
      })
    )
  }

  it('свернули — звук у нативного плеера с места видео; вернулись — видео с его места', async () => {
    const wrapper = mountPlayer()
    isPlaying.value = true
    await flushPromises()

    appInBackground.value = true
    await flushPromises()
    expect(m.playNative).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://pt.example/v.mp4', position: 30, isPlaying: true })
    )
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled()

    // Видео встало — уведомление о паузе не шлём: состояние у нативного плеера.
    vi.mocked(backgroundMediaController.update).mockClear()
    isPlaying.value = false
    await flushPromises()
    expect(backgroundMediaController.update).not.toHaveBeenCalled()

    // Capacitor говорит «вернулись» раньше, чем страница станет видна: play() — после.
    hidden = true
    vi.mocked(HTMLMediaElement.prototype.play).mockClear()
    appInBackground.value = false
    await flushPromises()
    expect(m.stopNative).toHaveBeenCalled()
    expect(video.currentTime).toBe(95)
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('ролик из очереди: ExoPlayer получает и следующие; ушёл вперёд — открываем тот ролик', async () => {
    const onNativeAdvanced = vi.fn()
    const wrapper = mountPlayer({
      queueTail: () => [{ url: 'https://pt.example/next.m3u8', title: 'Следующий' }],
      onNativeAdvanced,
    })
    isPlaying.value = true
    await flushPromises()
    appInBackground.value = true
    await flushPromises()
    expect(m.playNative).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://pt.example/v.mp4',
        queue: [
          expect.objectContaining({ url: 'https://pt.example/v.mp4', title: 'Ролик' }),
          { url: 'https://pt.example/next.m3u8', title: 'Следующий' },
        ],
      })
    )

    m.stopNative.mockResolvedValueOnce({
      active: true,
      position: 12,
      isPlaying: true,
      index: 1,
    } as never)
    vi.mocked(HTMLMediaElement.prototype.play).mockClear()
    appInBackground.value = false
    await flushPromises()
    expect(onNativeAdvanced).toHaveBeenCalledWith(1, 12, true)
    // Этот ролик уже доигран — сам не продолжает.
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('без очереди — один ролик, как раньше', async () => {
    const wrapper = mountPlayer({ queueTail: () => [] })
    isPlaying.value = true
    await flushPromises()
    appInBackground.value = true
    await flushPromises()
    expect(m.playNative).toHaveBeenCalledWith(
      expect.not.objectContaining({ queue: expect.anything() })
    )
    wrapper.unmount()
  })

  it('свернули на паузе — звук сам не включается, «пуск» из уведомления — включает', async () => {
    const wrapper = mountPlayer()
    isPlaying.value = true
    await flushPromises()
    isPlaying.value = false
    await flushPromises()

    appInBackground.value = true
    await flushPromises()
    expect(m.playNative).not.toHaveBeenCalled()

    m.handle!.onPlay!()
    expect(m.playNative).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('свой файл до загрузки (blob:) нативному плееру не открыть — остаётся видео', async () => {
    Object.defineProperty(video, 'currentSrc', { value: 'blob:app/1', configurable: true })
    const wrapper = mountPlayer()
    isPlaying.value = true
    await flushPromises()
    appInBackground.value = true
    await flushPromises()
    expect(m.playNative).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('VP-11: отказ нативного плеера не оставляет веб-плеер без воспроизведения после возврата', async () => {
    m.playNative.mockRejectedValueOnce(new Error('unavailable'))
    const wrapper = mountPlayer()
    isPlaying.value = true
    await flushPromises()
    appInBackground.value = true
    await flushPromises()
    expect(m.playNative).toHaveBeenCalledOnce()
    isPlaying.value = false
    appInBackground.value = false
    await flushPromises()
    wrapper.unmount()
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
  })
  it('VP-12: возврат видимости не запускает уже закрытый плеер', async () => {
    let resume!: () => void
    m.stopNative.mockImplementationOnce(async () => {
      await new Promise<void>((done) => {
        resume = done
      })
      return { active: true, position: 95, isPlaying: true }
    })
    const wrapper = mountPlayer()
    isPlaying.value = true
    await flushPromises()
    appInBackground.value = true
    await flushPromises()
    isPlaying.value = false
    appInBackground.value = false
    await flushPromises()
    hidden = true
    resume()
    await flushPromises()
    wrapper.unmount()
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
  })

  it.each(['source', 'owner', 'pause'])(
    'VP-11: отмена отложенного запуска при смене состояния %s',
    async (reason) => {
      const src = ref('a')
      const wrapper = mountPlayer({ sourceUrl: () => src.value })
      m.playNative.mockRejectedValueOnce(new Error('unavailable'))
      isPlaying.value = true
      await flushPromises()
      appInBackground.value = true
      await flushPromises()
      isPlaying.value = false
      if (reason === 'source') src.value = 'b'
      else if (reason === 'owner') m.owner = 'new-player'
      else m.handle!.onPause!()
      appInBackground.value = false
      await flushPromises()
      expect(video.play).not.toHaveBeenCalled()
      wrapper.unmount()
    }
  )

  it.each(['resume', 'unmount', 'changed'])(
    'следующая запись ждет видимости страницы: %s',
    async (action) => {
      const onNativeAdvanced = vi.fn()
      const src = ref('first')
      const wrapper = mountPlayer({
        onNativeAdvanced,
        sourceUrl: () => src.value,
        queueTail: () => [{ url: 'https://pt.example/next.m3u8', title: 'next' }],
      })
      isPlaying.value = true
      await flushPromises()
      appInBackground.value = true
      await flushPromises()
      isPlaying.value = false
      hidden = true
      m.stopNative.mockResolvedValueOnce({
        active: true,
        position: 3.5,
        isPlaying: false,
        index: 1,
      } as never)
      appInBackground.value = false
      await flushPromises()
      expect(onNativeAdvanced).not.toHaveBeenCalled()
      if (action === 'unmount') wrapper.unmount()
      if (action === 'changed') src.value = 'other'
      hidden = false
      document.dispatchEvent(new Event('visibilitychange'))
      document.dispatchEvent(new Event('visibilitychange'))
      await flushPromises()
      if (action === 'resume') {
        expect(onNativeAdvanced).toHaveBeenCalledExactlyOnceWith(1, 3.5, false)
      } else expect(onNativeAdvanced).not.toHaveBeenCalled()
      expect(video.play).not.toHaveBeenCalled()
      if (action !== 'unmount') wrapper.unmount()
    }
  )
})
