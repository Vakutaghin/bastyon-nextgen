import { describe, it, expect, vi } from 'vitest'
import type { OfflineMeta } from '@/services/offline-video/types'
import { h, item, fake, SOURCE, UUID, URL1, DAY, videoInfo } from './fixtures'
import { useOfflineVideosStore } from '../offline-videos-store'
describe('offline-videos: очередь и подписки', () => {
  it('ролик в обработке и недоступная нода', async () => {
    h.backend = fake().backend
    const store = useOfflineVideosStore()
    h.info.mockResolvedValueOnce(videoInfo(2))
    expect(await store.prepare(SOURCE)).toEqual({ kind: 'processing' })
    h.info.mockRejectedValueOnce(new Error('down'))
    expect(await store.prepare(SOURCE)).toEqual({ kind: 'unavailable' })
  })

  it('выбор качества и постановка в очередь от своего аккаунта', async () => {
    const f = fake()
    h.backend = f.backend
    const store = useOfflineVideosStore()
    h.info.mockResolvedValue(videoInfo())
    const ready = await store.prepare(SOURCE)
    if (ready.kind !== 'ready') throw new Error('not ready')
    expect(ready.choice.qualities.map((q) => q.height)).toEqual([144, 360])
    expect(ready.choice.free).toBe(10_000_000_000)

    expect(store.autoQuality(ready.choice)).toBeNull()
    store.setQualityPref(240)
    expect(store.autoQuality(ready.choice)?.height).toBe(144)
    expect(localStorage.getItem('offline:quality')).toBe('240')
    expect(
      store.autoQuality({ ...ready.choice, source: { ...SOURCE, kind: 'audio' } })?.height
    ).toBe(144)

    const started = await store.start(ready.choice, ready.choice.qualities[1]!)
    expect(f.backend.enqueue).toHaveBeenCalledTimes(1)
    const [job, m] = f.backend.enqueue.mock.calls[0]!
    expect(job.id).toBe(`${UUID}-360`)
    expect(job.sources).toEqual(['https://peertube701.pocketnet.app/hls/f-360.mp4'])
    expect(m.accounts).toEqual(['PMe'])
    expect(store.mineFor(URL1)?.id).toBe(started.id)
  })

  it('файл уже скачал другой аккаунт — себя дописать, второй раз не качать', async () => {
    const f = fake([item({ accounts: ['POther'] })])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    h.info.mockResolvedValue(videoInfo())
    const ready = await store.prepare(SOURCE)
    if (ready.kind !== 'ready') throw new Error('not ready')
    await store.start(ready.choice, ready.choice.qualities[0]!)
    expect(f.backend.enqueue).not.toHaveBeenCalled()
    expect(f.items.get(`${UUID}-144`)!.meta.accounts).toEqual(['POther', 'PMe'])
    expect(store.mineFor(URL1)).not.toBeNull()
  })

  it('пачка: своё мимо, чужое — дописать себя, повторы один раз, недоступное и в обработке — пропуск', async () => {
    const other = item({
      id: 'o-144',
      uuid: 'o',
      peertubeUrl: 'peertube://h/o',
      accounts: ['POther'],
    })
    const own = item({ id: 'm-144', uuid: 'm', peertubeUrl: 'peertube://h/m' })
    const f = fake([other, own])
    h.backend = f.backend
    h.info.mockImplementation(async (_host: string, id: string) => {
      if (id === 'busy') return videoInfo(2)
      if (id === 'gone') throw new Error('down')
      return videoInfo()
    })
    const store = useOfflineVideosStore()
    await store.hydrate()
    const src = (url: string) => ({ ...SOURCE, peertubeUrl: url })
    const steps: string[] = []
    const batch = await store.prepareMany(
      [
        src(URL1),
        src(URL1),
        src('peertube://h/m'),
        src('peertube://h/o'),
        src('peertube://h/busy'),
        src('peertube://h/gone'),
      ],
      (done, total) => steps.push(`${done}/${total}`)
    )
    expect(batch.choices.map((c) => c.source.peertubeUrl)).toEqual([URL1])
    expect(batch).toMatchObject({ claimed: 1, skipped: 2, free: 10_000_000_000 })
    expect(batch.rows).toEqual([
      { height: 144, size: 100 },
      { height: 360, size: 300 },
    ])
    expect(steps[0]).toBe('0/3')
    expect(steps[steps.length - 1]).toBe('3/3')
    expect(store.mineFor('peertube://h/o')?.id).toBe('o-144')
    expect(h.info).toHaveBeenCalledTimes(3)
  })

  it('пачка в очередь: у видео — ближайшее не выше выбранного, у аудио — самое маленькое', async () => {
    const f = fake()
    h.backend = f.backend
    h.info.mockResolvedValue(videoInfo())
    const store = useOfflineVideosStore()
    await store.hydrate()
    const batch = await store.prepareMany([
      SOURCE,
      { ...SOURCE, peertubeUrl: 'peertube://h/song/audio', kind: 'audio' as const },
    ])
    expect(store.batchSize(batch, 240)).toBe(100 + 100)
    expect(store.batchSize(batch, 1080)).toBe(300 + 100)
    expect(await store.startMany(batch, 1080)).toEqual({ started: 2, failed: 0 })
    const heights = f.backend.enqueue.mock.calls.map(([, m]) => (m as OfflineMeta).height)
    expect(heights).toEqual([360, 144])
    expect(store.mine).toHaveLength(2)
  })

  it('подписки сами: выключено — ничего не качает, но скачанное само старше недели уходит', async () => {
    const now = 100 * DAY
    const f = fake([
      item({ id: 'old-360', uuid: 'old', peertubeUrl: 'peertube://h/old', auto: now - 7 * DAY }),
      item({ id: 'kept-360', uuid: 'kept', peertubeUrl: 'peertube://h/kept' }),
    ])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    await store.runAuto(now)
    expect([...store.items.keys()]).toEqual(['kept-360'])
    expect(h.subscriptions).not.toHaveBeenCalled()
  })

  it('подписки сами: на Wi-Fi — свежие ролики в качестве по умолчанию, с пометкой; в обработке — в следующий раз', async () => {
    const now = 100 * DAY
    const f = fake()
    const unmetered = vi.fn(async () => true)
    h.backend = { ...f.backend, unmetered }
    const sub = (id: string, ms: number) => ({
      source: { ...SOURCE, peertubeUrl: `peertube://h/${id}` },
      time: ms,
      type: 'video',
      videoUrl: `peertube://h/${id}`,
      timestamp: new Date(ms).toISOString(),
    })
    h.subscriptions.mockResolvedValue([
      sub('yesterday', now - 2 * DAY),
      sub('busy', now - 2_000),
      sub('fresh', now - 1_000),
    ])
    h.info.mockImplementation(async (_host: string, id: string) =>
      id === 'busy' ? videoInfo(2) : { ...videoInfo(), uuid: id }
    )
    const store = useOfflineVideosStore()
    await store.hydrate()
    store.setQualityPref(240)

    // Платная сеть — не трогаем.
    unmetered.mockResolvedValueOnce(false)
    await store.setAutoSubs(true)
    expect(h.subscriptions).not.toHaveBeenCalled()

    await store.runAuto(now)
    const metas = f.backend.enqueue.mock.calls.map(([, m]) => m as OfflineMeta)
    // Вчерашний — до окна первой проверки (сутки); 240 нет — ближайшее ниже, 144.
    expect(metas.map((m) => [m.peertubeUrl, m.height, m.auto])).toEqual([
      ['peertube://h/fresh', 144, now],
    ])
    expect(localStorage.getItem('offline:auto-since:PMe')).toBe(String(now - 2_001))

    // Ролик обработался — следующая проверка его берёт, скачанное второй раз — нет.
    h.info.mockImplementation(async (_host: string, id: string) => ({ ...videoInfo(), uuid: id }))
    await store.runAuto(now + 60_000)
    expect(f.backend.enqueue.mock.calls.map(([, m]) => (m as OfflineMeta).peertubeUrl)).toEqual([
      'peertube://h/fresh',
      'peertube://h/busy',
    ])

    // «Оставить» — пометки больше нет, через неделю не уйдёт.
    const fresh = store.itemFor('peertube://h/fresh')!
    await store.keep(fresh.id)
    expect(store.items.get(fresh.id)?.meta.auto).toBeNull()
    await store.runAuto(now + 30 * DAY)
    expect(store.items.has(fresh.id)).toBe(true)
    expect(store.itemFor('peertube://h/busy')).toBeNull()
  })
})
