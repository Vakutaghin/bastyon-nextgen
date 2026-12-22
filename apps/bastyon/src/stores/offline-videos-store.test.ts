import { describe, it, expect, vi } from 'vitest'
import type { OfflineBackend } from '@/services/offline-video/types'
import { h, item, fake, SOURCE, UUID, URL1, videoInfo } from './offline-videos/fixtures'
import { PeerTubeFetchError } from '@/helpers/api/peertube-api'
import { t } from '@/i18n'
import { knownLocalCopy } from '@/services/offline-video/offline-lookup'
import { useOfflineVideosStore } from './offline-videos-store'
describe('offline-videos: хранение и восстановление', () => {
  it('при смене аккаунта закрывает плеер и выбор качества даже для общего файла', async () => {
    const shared = item({ accounts: ['PMe', 'POther'] })
    h.backend = fake([shared]).backend
    h.info.mockResolvedValue(videoInfo())
    const store = useOfflineVideosStore()
    const prepared = await store.prepare(SOURCE)
    if (prepared.kind !== 'ready') throw new Error('expected choice')
    store.openSheet(prepared.choice)
    store.openPlayer(shared.id)
    expect(store.opened?.id).toBe(shared.id)
    h.auth!.getUserAddress = 'POther'
    expect(store.opened).toBeNull()
    expect(store.sheet).toBeNull()
    store.openBatchSheet(await store.prepareMany([]))
    h.auth!.getUserAddress = null
    expect(store.batchSheet).toBeNull()
  })

  it('не открывает чужие и незавершенные записи, закрывает удаленную копию', async () => {
    const other = item({ accounts: ['POther'] })
    const f = fake([other])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    store.openPlayer(other.id)
    expect(store.opened).toBeNull()
    const queued = item({}, 'queued')
    f.changed({ id: queued.id, item: queued })
    store.openPlayer(queued.id)
    expect(store.opened).toBeNull()
    const done = item()
    f.changed({ id: done.id, item: done })
    expect(store.opened).toBeNull()
    store.openPlayer(done.id)
    expect(store.opened?.id).toBe(done.id)
    f.changed({ id: done.id, item: null })
    f.changed({ id: done.id, item: done })
    expect(store.opened).toBeNull()
  })

  it('общая ссылка ведет в аудио, когда у текущего аккаунта только треки', async () => {
    const track = item({ kind: 'audio' })
    const f = fake([
      track,
      item({ id: 'other', uuid: 'other', accounts: ['POther'], peertubeUrl: 'peertube://h/other' }),
    ])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    expect(store.downloadsPath).toBe('/audio/downloads')
    const video = item({ id: 'video', uuid: 'video', peertubeUrl: 'peertube://h/video' })
    f.changed({ id: video.id, item: video })
    expect(store.downloadsPath).toBe('/video/downloads')
    await store.remove(video.id)
    expect(store.downloadsPath).toBe('/audio/downloads')
    await store.remove(track.id)
    expect(store.downloadsPath).toBe('/video/downloads')
  })

  it('список: свои — свежие сверху; чужие не видны, но копия плееру известна', async () => {
    const f = fake([
      item({ id: 'a-144', uuid: 'a', peertubeUrl: 'peertube://h/a', createdAt: 1 }),
      item({ id: 'b-144', uuid: 'b', peertubeUrl: 'peertube://h/b', createdAt: 5 }),
      item({ id: 'c-144', uuid: 'c', peertubeUrl: 'peertube://h/c', accounts: ['POther'] }),
    ])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    expect(store.available).toBe(true)
    expect(store.mine.map((i) => i.id)).toEqual(['b-144', 'a-144'])
    expect(store.mineFor('peertube://h/c')).toBeNull()
    expect(store.itemFor('peertube://h/c')?.id).toBe('c-144')
    expect(knownLocalCopy('peertube://h/c')?.id).toBe('c-144')
  })

  it('события: ролик целиком и ход загрузки отдельно', async () => {
    const f = fake()
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    const queued = item({}, 'downloading')
    f.changed({ id: queued.id, item: queued })
    expect(store.mine).toHaveLength(1)
    f.progress({ id: queued.id, received: 40, total: 100 })
    expect(store.progress.get(queued.id)).toEqual({ received: 40, total: 100 })
    expect(knownLocalCopy(URL1)).toBeNull()
    f.changed({ id: queued.id, item: item() })
    expect(store.progress.has(queued.id)).toBe(false)
    expect(knownLocalCopy(URL1)?.id).toBe(queued.id)
    f.changed({ id: queued.id, item: null })
    expect(store.mine).toHaveLength(0)
    expect(knownLocalCopy(URL1)).toBeNull()
  })

  it('без бэкенда на платформе — недоступно, без ошибок', async () => {
    h.backend = null
    const store = useOfflineVideosStore()
    await store.hydrate()
    expect(store.available).toBe(false)
    expect(store.ready).toBe(true)
  })

  it('где хранить: перенос с ходом, список и место заново; ошибка — код, всё как было', async () => {
    const f = fake([item()])
    let moving: (p: { done: number; total: number }) => void = () => {}
    let finish: (l: unknown) => void = () => {}
    const there = {
      path: '/Volumes/Disk/Bastyon offline',
      isDefault: false,
      unavailable: null,
      free: 9,
    }
    const backend = {
      ...f.backend,
      location: vi.fn(async () => ({
        path: '/app/offline',
        isDefault: true,
        unavailable: null,
        free: 5,
      })),
      moveTo: vi.fn(() => new Promise((resolve) => (finish = resolve))),
      onMoving: vi.fn(async (cb: typeof moving) => {
        moving = cb
        return () => {}
      }),
    }
    h.backend = backend as unknown as OfflineBackend
    const store = useOfflineVideosStore()
    await store.hydrate()
    expect(store.canChooseLocation).toBe(true)
    await store.refreshLocation()
    expect(store.location?.isDefault).toBe(true)

    const done = store.moveTo('/Volumes/Disk')
    await vi.waitFor(() => expect(store.moving).toEqual({ done: 0, total: 0 }))
    moving({ done: 1, total: 1 })
    expect(store.moving).toEqual({ done: 1, total: 1 })
    finish(there)
    await done
    expect(backend.moveTo).toHaveBeenCalledWith('/Volumes/Disk')
    expect(store.location).toEqual(there)
    expect(store.moving).toBeNull()
    expect(f.backend.list).toHaveBeenCalledTimes(2)
    // Событие после переноса ход не показывает.
    moving({ done: 1, total: 1 })
    expect(store.moving).toBeNull()

    backend.moveTo.mockImplementation(() => Promise.reject('no_space'))
    await expect(store.moveTo(null)).rejects.toThrow('no_space')
    expect(store.location).toEqual(there)
    expect(store.moving).toBeNull()
  })

  it('удалить у себя: общий файл остаётся другому, последний — стирается', async () => {
    const f = fake([item({ accounts: ['PMe', 'POther'] })])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    await store.remove(`${UUID}-144`)
    expect(f.backend.remove).not.toHaveBeenCalled()
    expect(f.items.get(`${UUID}-144`)!.meta.accounts).toEqual(['POther'])
    expect(store.mine).toHaveLength(0)

    h.auth!.getUserAddress = 'POther'
    await store.remove(`${UUID}-144`)
    expect(f.backend.remove).toHaveBeenCalledWith(`${UUID}-144`)
    expect(store.items.size).toBe(0)
  })

  it('аккаунт удалён с устройства — его адрес уходит, ненужный никому файл стирается', async () => {
    const f = fake([
      item({ id: 'a-144', uuid: 'a', peertubeUrl: 'peertube://h/a', accounts: ['PGone'] }),
      item({ id: 'b-144', uuid: 'b', peertubeUrl: 'peertube://h/b', accounts: ['PGone', 'PMe'] }),
    ])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.forgetAccount('PGone')
    expect(f.backend.remove).toHaveBeenCalledWith('a-144')
    expect(f.items.get('b-144')!.meta.accounts).toEqual(['PMe'])
  })

  it('веб: ролик качает другая вкладка — пауза, отмена и «удалить всё» говорят, где его остановить', async () => {
    const id = `${UUID}-144`
    const f = fake([item({}, 'downloading')])
    const busy = async () => {
      throw new Error('busy')
    }
    f.backend.pause.mockImplementation(busy)
    f.backend.remove.mockImplementation(busy)
    f.backend.clear.mockImplementation(busy)
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()

    await store.pause(id)
    await store.remove(id)
    await store.clearAll()
    // Ролик остаётся в списке: его загрузка идёт дальше.
    expect(store.mine.map((i) => i.id)).toEqual([id])
    expect(h.toast).toHaveBeenCalledTimes(3)
    expect(t('offlineVideo.otherTab')).not.toBe('offlineVideo.otherTab')
    expect(h.toast).toHaveBeenLastCalledWith({
      message: t('offlineVideo.otherTab'),
      description: t('offlineVideo.otherTabHint'),
      key: 'offline-other-tab',
    })

    // Прочие ошибки — как раньше: наверх, без этого тоста.
    f.backend.remove.mockRejectedValueOnce(new Error('io'))
    await expect(store.remove(id)).rejects.toThrow('io')
    f.backend.pause.mockRejectedValueOnce(new Error('io'))
    await expect(store.pause(id)).rejects.toThrow('io')
    expect(h.toast).toHaveBeenCalledTimes(3)
  })

  it('выход из всех аккаунтов стирает всё', async () => {
    const f = fake([item()])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.clearAll()
    expect(f.backend.clear).toHaveBeenCalled()
    expect(store.items.size).toBe(0)
  })

  it('автор удалил: ролика нет нигде — пометка, файл остаётся; сбой сети — ничего', async () => {
    const f = fake([item()])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    const it = store.items.get(`${UUID}-144`)!

    h.info.mockRejectedValueOnce(new PeerTubeFetchError('net', 'timeout'))
    await store.checkDeleted(it, 50)
    expect(f.backend.patchMeta).not.toHaveBeenCalled()

    h.info.mockResolvedValueOnce(videoInfo())
    await store.checkDeleted(it, 60)
    expect(f.items.get(it.id)!.meta).toMatchObject({ checkedAt: 60 })
    expect(f.items.get(it.id)!.meta.authorDeleted).toBeUndefined()

    h.info.mockRejectedValueOnce(new PeerTubeFetchError('gone', 'not-found'))
    await store.checkDeleted(store.items.get(it.id)!, 70)
    expect(f.items.get(it.id)!.meta).toMatchObject({ authorDeleted: 70, checkedAt: 70 })
    expect(f.backend.remove).not.toHaveBeenCalled()
    expect(store.mine[0]!.meta.authorDeleted).toBe(70)
  })

  it('сеть вернулась — упавшее из-за сети продолжается само', async () => {
    const f = fake([
      {
        ...item({ id: 'n-144', uuid: 'n', peertubeUrl: 'peertube://h/n' }, 'failed'),
        state: { status: 'failed', received: 5, total: 100, error: 'network' },
      },
      {
        ...item({ id: 'x-144', uuid: 'x', peertubeUrl: 'peertube://h/x' }, 'failed'),
        state: { status: 'failed', received: 5, total: 100, error: 'hash_mismatch' },
      },
    ])
    h.backend = f.backend
    const store = useOfflineVideosStore()
    await store.hydrate()
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(f.backend.resume).toHaveBeenCalledWith('n-144'))
    expect(f.backend.resume).not.toHaveBeenCalledWith('x-144')
  })
})
