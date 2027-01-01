// Плеер закрыли (или сменили ролик), пока ролик грузился: загрузка обрывается,
// и ролик не запускается потом сам. Жалоба с Windows: ролик подвис на
// загрузке, окно закрыли, а через время он заиграл вне страницы, параллельно
// с другим плеером, и остановить его было нечем.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'

import type { VideoSources } from '@/helpers/api/peertube-url'

const net = vi.hoisted(() => ({ getVideoSourcesFromUrl: vi.fn() }))
vi.mock('@/helpers/api/peertube-url', () => ({
  getVideoSourcesFromUrl: net.getVideoSourcesFromUrl,
  PeerTubeFetchError: class extends Error {},
}))

const hlsMock = vi.hoisted(() => {
  type Level = { width: number; height: number }
  const created: FakeHls[] = []
  class FakeHls {
    static isSupported = (): boolean => true
    static Events = {
      MANIFEST_PARSED: 'manifestParsed',
      LEVEL_SWITCHED: 'levelSwitched',
      FRAG_BUFFERED: 'fragBuffered',
    }
    levels: Level[] = []
    firstLevel = 0
    startLevel = -1
    manualLevel = -1
    get loadLevel(): number {
      return this.manualLevel
    }
    set loadLevel(index: number) {
      this.manualLevel = index
    }
    get currentLevel(): number {
      return Math.max(0, this.manualLevel)
    }
    set currentLevel(index: number) {
      this.manualLevel = index
    }
    loadSource = vi.fn()
    attachMedia = vi.fn()
    startLoad = vi.fn()
    stopLoad = vi.fn()
    on = vi.fn()
    destroy = vi.fn()
    emit(event: string): void {
      this.on.mock.calls.filter(([name]) => name === event).forEach(([, cb]) => cb())
    }
    constructor() {
      created.push(this)
    }
  }
  return { FakeHls, created }
})
vi.mock('hls.js', () => ({ default: hlsMock.FakeHls }))
vi.mock('@/services/media/hls-error-recovery', () => ({
  attachHlsErrorRecovery: vi.fn(() => vi.fn()),
  HLS_LOAD_POLICY: {},
}))
vi.mock('../services/network-quality', () => ({
  applyNetworkQualityCap: vi.fn(),
  knownBandwidth: () => null,
  rememberBandwidth: vi.fn(),
}))
vi.mock('../services/codec-support', () => ({
  canDecodeH264: () => true,
  isLinuxDesktopApp: () => false,
}))

import { VIDEO_LOAD_WATCHDOG_MS } from '@/services/media/video-player-consts'
import { attachHlsErrorRecovery } from '@/services/media/hls-error-recovery'
import { VIDEO_QUALITY_KEY } from '@/blockchain/constants/storage'
import { reloadPreferredQualityForTests, setPreferredQuality } from '@/services/media/video-quality'
import { changeTorRoute } from '@/helpers/tor/route-lifetime'
import { videoPlayerManager } from '@/services/media/video-player-manager'
import { useVideoHls } from './use-video-hls'

const VIDEO_URL = 'peertube://video.example.org/clip'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

function setup(props = { videoUrl: VIDEO_URL, autoplay: false }) {
  const video = document.createElement('video')
  const play = vi.spyOn(video, 'play').mockResolvedValue()
  const load = vi.spyOn(video, 'load').mockImplementation(() => {})
  let api!: ReturnType<typeof useVideoHls>
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useVideoHls(
          props,
          ref(video),
          ref(1),
          ref(1),
          ref('player-1'),
          () => {},
          () => {},
          ref(false),
          () => {}
        )
        return () => h('div')
      },
    })
  )
  return { video, play, load, api, wrapper }
}

describe('useVideoHls — закрыли, пока грузилось', () => {
  beforeEach(() => {
    hlsMock.created.length = 0
    net.getVideoSourcesFromUrl.mockReset()
  })

  it('сервер ответил после закрытия плеера — поток не открывается, ролик не играет', async () => {
    const sources = deferred<VideoSources>()
    net.getVideoSourcesFromUrl.mockReturnValue(sources.promise)
    const { play, api, wrapper } = setup()

    const init = api.initPlayer(true)
    wrapper.unmount()
    sources.resolve({
      hlsPlaylistUrl: 'https://video.example.org/master.m3u8',
      progressiveUrl: null,
    })
    await init

    expect(hlsMock.created).toHaveLength(0)
    expect(play).not.toHaveBeenCalled()
  })

  it('прямой mp4: закрыли до метаданных — источник снят, догрузившийся ролик не играет', async () => {
    net.getVideoSourcesFromUrl.mockResolvedValue({
      hlsPlaylistUrl: null,
      progressiveUrl: 'https://video.example.org/clip-240.mp4',
    })
    const { video, play, load, api, wrapper } = setup()

    await api.initPlayer(true)
    expect(video.getAttribute('src')).toBe('https://video.example.org/clip-240.mp4')
    load.mockClear()

    wrapper.unmount()
    expect(video.hasAttribute('src')).toBe(false)
    expect(load).toHaveBeenCalledTimes(1)

    // Метаданные старого источника всё же пришли — ролик не запускается.
    video.dispatchEvent(new Event('loadedmetadata'))
    expect(play).not.toHaveBeenCalled()
    expect(api.isInitialized.value).toBe(false)
  })

  it('нет локального файла - без согласия не запускает сетевой источник', async () => {
    net.getVideoSourcesFromUrl.mockResolvedValue({
      hlsPlaylistUrl: 'https://video.example.org/master.m3u8',
      progressiveUrl: null,
    })
    const { api, wrapper } = setup()
    await api.initPlayer(true, true)
    expect(hlsMock.created).toHaveLength(0)
    wrapper.unmount()
  })

  it('при смене маршрута закрывает HLS даже в PiP после размонтирования', async () => {
    net.getVideoSourcesFromUrl.mockResolvedValue({
      hlsPlaylistUrl: 'https://video.example.org/master.m3u8',
      progressiveUrl: null,
    })
    const { api, video, wrapper } = setup()
    await api.initPlayer(true)
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video })
    try {
      wrapper.unmount()
      expect(hlsMock.created[0]?.destroy).not.toHaveBeenCalled()
      changeTorRoute()
      video.dispatchEvent(new Event('leavepictureinpicture'))
      expect(hlsMock.created[0]?.destroy).toHaveBeenCalledOnce()
    } finally {
      Reflect.deleteProperty(document, 'pictureInPictureElement')
    }
  })

  it('HLS: закрыли до разбора плейлиста — поток закрыт, источник снят', async () => {
    net.getVideoSourcesFromUrl.mockResolvedValue({
      hlsPlaylistUrl: 'https://video.example.org/master.m3u8',
      progressiveUrl: null,
    })
    const { video, api, wrapper } = setup()
    await api.initPlayer(true)
    expect(hlsMock.created).toHaveLength(1)
    video.setAttribute('src', 'blob:mse')

    wrapper.unmount()
    expect(hlsMock.created[0]?.destroy).toHaveBeenCalledTimes(1)
    expect(video.hasAttribute('src')).toBe(false)
  })

  it('сменили ролик, пока прошлый искался на сервере, — прошлый не занимает плеер', async () => {
    const sources = deferred<VideoSources>()
    net.getVideoSourcesFromUrl.mockReturnValue(sources.promise)
    const { play, api } = setup()

    const init = api.initPlayer(true)
    api.abortLoading()
    sources.resolve({
      hlsPlaylistUrl: 'https://video.example.org/master.m3u8',
      progressiveUrl: null,
    })
    await init

    expect(hlsMock.created).toHaveLength(0)
    expect(play).not.toHaveBeenCalled()
    // Спиннер оборванной загрузки не остаётся висеть — видна кнопка пуска.
    expect(api.isLoading.value).toBe(false)
  })
})

describe('useVideoHls — качество помнится', () => {
  const LEVELS = [
    { width: 640, height: 360 },
    { width: 256, height: 144 },
  ]

  beforeEach(() => {
    localStorage.clear()
    reloadPreferredQualityForTests()
    hlsMock.created.length = 0
    net.getVideoSourcesFromUrl.mockReset()
    net.getVideoSourcesFromUrl.mockResolvedValue({
      hlsPlaylistUrl: 'https://video.example.org/master.m3u8',
      progressiveUrl: null,
    })
  })

  async function started(levels = LEVELS) {
    const player = setup()
    await player.api.initPlayer(true)
    const hls = hlsMock.created[hlsMock.created.length - 1]!
    hls.levels = levels
    hls.emit('manifestParsed')
    return { ...player, hls }
  }

  it('выбрали 144p — следующий ролик начинает с него, ничего выше не качая', async () => {
    const first = await started()
    expect(first.hls.manualLevel).toBe(-1)
    expect(first.api.isAutoQuality.value).toBe(true)
    first.api.setQualityLevel(1)
    expect(localStorage.getItem(VIDEO_QUALITY_KEY)).toBe('144')

    const second = await started()
    expect(second.hls.startLevel).toBe(1)
    expect(second.hls.manualLevel).toBe(1)
    expect(second.api.isAutoQuality.value).toBe(false)
    expect(second.api.getCurrentQualityLabel.value).toBe('144p')
  })

  it('такого качества у ролика нет — ближайшее ниже, а выбор не меняется', async () => {
    setPreferredQuality(720)
    const { hls } = await started()
    expect(hls.manualLevel).toBe(0)
    expect(localStorage.getItem(VIDEO_QUALITY_KEY)).toBe('720')
  })

  it('«Авто» — снова подбирает плеер, в этом ролике и в следующих', async () => {
    setPreferredQuality(144)
    const { api, hls } = await started()
    api.setQualityLevel(-1)
    expect(hls.manualLevel).toBe(-1)
    expect(localStorage.getItem(VIDEO_QUALITY_KEY)).toBeNull()
    const next = await started()
    expect(next.hls.startLevel).toBe(-1)
    expect(next.hls.manualLevel).toBe(-1)
  })

  it('качество сменили в одном плеере — остальные переходят на него', async () => {
    const a = await started()
    const b = await started()
    b.api.setQualityLevel(1)
    await nextTick()
    expect(a.hls.manualLevel).toBe(1)
    expect(a.api.isAutoQuality.value).toBe(false)
  })

  it('смотрят другой ролик — этот не качает, пока его не запустят снова', async () => {
    const { api, hls, video } = await started()
    api.suspendLoad()
    expect(hls.stopLoad).toHaveBeenCalledTimes(1)
    expect(hls.startLoad).not.toHaveBeenCalled()
    video.dispatchEvent(new Event('play'))
    video.dispatchEvent(new Event('seeking'))
    expect(hls.startLoad).toHaveBeenCalledTimes(1)
  })

  it('после suspendLoad открыли другой поток — старый не запускается', async () => {
    const { api, hls, video } = await started()
    api.suspendLoad()
    await api.initPlayer(true)
    video.dispatchEvent(new Event('play'))
    expect(hls.startLoad).not.toHaveBeenCalled()
  })
})

describe('смена источника', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    hlsMock.created.length = 0
    net.getVideoSourcesFromUrl.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('ответ после таймаута не открывает поток за сообщением об ошибке', async () => {
    const sources = deferred<VideoSources>()
    net.getVideoSourcesFromUrl.mockReturnValue(sources.promise)
    const { api, wrapper } = setup()
    const init = api.initPlayer(true)
    await vi.advanceTimersByTimeAsync(VIDEO_LOAD_WATCHDOG_MS)
    expect(api.error.value).toBeTruthy()
    sources.resolve({ hlsPlaylistUrl: 'https://video.example/master.m3u8', progressiveUrl: null })
    await init
    expect(hlsMock.created).toHaveLength(0)
    wrapper.unmount()
  })

  async function fallback() {
    net.getVideoSourcesFromUrl.mockResolvedValue({
      hlsPlaylistUrl: 'https://video.example/master.m3u8',
      progressiveUrl: 'https://video.example/video.mp4',
    })
    const player = setup()
    const { api, video } = player
    await api.initPlayer(true)
    const hls = hlsMock.created[0]!
    hls.levels = [{ width: 640, height: 360 }]
    hls.emit('manifestParsed')
    await nextTick()
    api.toggleQualityMenu()
    api.traffic.serverBytes = 400
    api.traffic.peerBytes = 200
    video.currentTime = 70
    Object.defineProperty(video, 'duration', { value: 120 })
    const fail = vi.mocked(attachHlsErrorRecovery).mock.lastCall![3]!
    fail()
    return { ...player, hls, fail }
  }

  it('при переходе на MP4 убирает качество HLS, сохраняет счетчики, позицию и паузу', async () => {
    const { api, video, play, wrapper, fail } = await fallback()
    expect(api.availableQualityLevels.value).toEqual([])
    expect(api.currentQualityLevel.value).toBeNull()
    expect(api.isQualityMenuOpen.value).toBe(false)
    expect(api.traffic).toMatchObject({ mode: 'server', serverBytes: 400, peerBytes: 200 })
    play.mockClear()
    video.currentTime = 0
    fail()
    video.dispatchEvent(new Event('loadedmetadata'))
    expect(video.currentTime).toBe(70)
    expect(play).not.toHaveBeenCalled()
    expect(api.error.value).toBeNull()
    wrapper.unmount()
  })

  it('зависший MP4 после обрыва HLS тоже ограничен таймаутом', async () => {
    const { api, wrapper, video } = await fallback()
    await vi.advanceTimersByTimeAsync(VIDEO_LOAD_WATCHDOG_MS)
    expect(api.isLoading.value).toBe(false)
    expect(api.error.value).toBeTruthy()
    video.currentTime = 0
    video.dispatchEvent(new Event('loadedmetadata'))
    expect(video.currentTime).toBe(0)
    wrapper.unmount()
  })
})

describe('смена активного плеера и ошибки воспроизведения', () => {
  const manifest = {
    hlsPlaylistUrl: 'https://video.example/master.m3u8',
    progressiveUrl: 'https://video.example/file.mp4',
  }
  beforeEach(() => {
    vi.useFakeTimers()
    net.getVideoSourcesFromUrl.mockResolvedValue(manifest)
    hlsMock.created.length = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })
  it('VP-07: первый ролик не перебивает новый при позднем ответе API', async () => {
    const { api, wrapper, play } = setup()
    const sources = deferred<VideoSources>()
    net.getVideoSourcesFromUrl.mockReturnValueOnce(sources.promise)
    const init = api.initPlayer(true)
    api.suspendLoad()
    sources.resolve(manifest)
    await init
    expect(hlsMock.created).toHaveLength(0)
    wrapper.unmount()
    expect(play).not.toHaveBeenCalled()
  })
  it('VP-08: MP4 не зависает навсегда после метаданных без первого кадра', async () => {
    net.getVideoSourcesFromUrl.mockResolvedValueOnce({ ...manifest, hlsPlaylistUrl: null })
    const { api, video, wrapper, play } = setup()
    play.mockReturnValue(new Promise(() => {}))
    await api.initPlayer(true)
    Object.defineProperty(video, 'paused', { value: false, configurable: true })
    video.dispatchEvent(new Event('loadedmetadata'))
    video.dispatchEvent(new Event('waiting'))
    await vi.advanceTimersByTimeAsync(VIDEO_LOAD_WATCHDOG_MS)
    wrapper.unmount()
    expect(api.error.value).toBeTruthy()
  })
  it('VP-09: при запуске другого ролика в PiP останавливается загрузка HLS', async () => {
    const { api, video, wrapper } = setup()
    await api.initPlayer(true)
    const hls = hlsMock.created[0]!
    hls.emit('manifestParsed')
    Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: video })
    try {
      wrapper.unmount()
      videoPlayerManager.pauseAllExcept('next-video')
      expect(hls.stopLoad).toHaveBeenCalled()
      const calls = vi.mocked(attachHlsErrorRecovery).mock.results
      const suspend = calls[calls.length - 1]!.value
      expect(suspend).toHaveBeenCalledWith(true)
      video.dispatchEvent(new Event('play'))
      expect(suspend).toHaveBeenLastCalledWith(false)
      expect(hls.startLoad).toHaveBeenCalledOnce()
    } finally {
      video.dispatchEvent(new Event('leavepictureinpicture'))
      Reflect.deleteProperty(document, 'pictureInPictureElement')
    }
  })
  it('контроль: при запуске другого URL статистика очищена', async () => {
    const props = { videoUrl: VIDEO_URL, autoplay: false }
    const { api, wrapper } = setup(props)
    await api.initPlayer(true)
    api.traffic.serverBytes = 1234
    api.abortLoading()
    props.videoUrl = 'peertube://video.example/next'
    await api.initPlayer(true)
    expect(api.traffic.serverBytes).toBe(0)
    wrapper.unmount()
  })
  it('VP-10: после ручного снижения качества резервный MP4 тоже ограничен выбором', async () => {
    setPreferredQuality(null)
    const { api, video, wrapper } = setup()
    const low = 'https://video.example/240.mp4'
    const { preferredQuality } = await import('@/services/media/video-quality')
    net.getVideoSourcesFromUrl.mockResolvedValueOnce({
      ...manifest,
      get progressiveUrl() {
        return preferredQuality.value === 240 ? low : manifest.progressiveUrl
      },
    })
    try {
      await api.initPlayer(true)
      const hls = hlsMock.created[0]!
      hls.levels = [
        { width: 426, height: 240 },
        { width: 1280, height: 720 },
      ]
      hls.emit('manifestParsed')
      api.setQualityLevel(0)
      await nextTick()
      vi.mocked(attachHlsErrorRecovery).mock.lastCall![3]!()
      expect(video.src).toBe(low)
    } finally {
      wrapper.unmount()
      setPreferredQuality(null)
    }
  })

  it('VP-08: при движении, паузе и после закрытия таймер не выдает ошибку', async () => {
    net.getVideoSourcesFromUrl.mockResolvedValueOnce({ ...manifest, hlsPlaylistUrl: null })
    const { api, video, wrapper } = setup()
    await api.initPlayer(true)
    let paused = false
    Object.defineProperty(video, 'paused', { get: () => paused, configurable: true })
    video.dispatchEvent(new Event('loadedmetadata'))
    video.currentTime = 10
    await vi.advanceTimersByTimeAsync(VIDEO_LOAD_WATCHDOG_MS)
    expect(api.error.value).toBeNull()
    paused = true
    video.dispatchEvent(new Event('pause'))
    await vi.advanceTimersByTimeAsync(VIDEO_LOAD_WATCHDOG_MS)
    expect(api.error.value).toBeNull()
    paused = false
    video.dispatchEvent(new Event('play'))
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(VIDEO_LOAD_WATCHDOG_MS)
    expect(api.error.value).toBeNull()
  })
})
