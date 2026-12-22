import { describe, expect, it, vi } from 'vitest'
import { file, RESULT, controllableUpload } from '@/stores/video-uploads/fixtures'
import { COVER_WAIT_MS, useVideoUploadsStore } from '@/stores/video-uploads-store'
describe('Обложки', () => {
  it('обложка: первый кадр по умолчанию, уходит на сервер, когда видео загружено', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const saveCover = vi.fn(async () => {})
    const frame = new Blob(['first'], { type: 'image/jpeg' })
    store.setDepsForTests({
      upload: up.upload as never,
      rename: vi.fn(),
      firstFrame: async () => frame,
      saveCover,
    })
    const id = store.start(file())!
    await vi.waitFor(() => expect(store.jobs[0]!.cover?.source).toBe('first'))
    expect(store.jobs[0]!.cover?.status).toBe('pending')
    expect(store.fileOf(id)?.name).toBe('Отпуск 2026.mp4')
    expect(saveCover).not.toHaveBeenCalled()

    up.finish()
    await vi.waitFor(() => expect(store.jobs[0]!.cover?.status).toBe('saved'))
    expect(saveCover).toHaveBeenCalledWith(
      expect.objectContaining({ host: 'pt.host', uuid: 'uuid1', address: 'PMe' })
    )
  })

  it('обложку выбрали во время загрузки — сервер получает её, а не первый кадр', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const images: string[] = []
    const saveCover = vi.fn(async ({ image }: { image: File }) => {
      images.push(await image.text())
    })
    store.setDepsForTests({
      upload: up.upload as never,
      rename: vi.fn(),
      firstFrame: async () => new Blob(['first']),
      saveCover: saveCover as never,
    })
    const id = store.start(file())!
    await vi.waitFor(() => expect(store.jobs[0]!.cover?.source).toBe('first'))
    store.setCover(id, new Blob(['frame 12']), 'frame', 12)
    up.finish()
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    await store.commitCover(id)
    expect(images).toEqual(['frame 12'])
    expect(store.jobs[0]!.cover).toMatchObject({ source: 'frame', time: 12, status: 'saved' })
  })

  it('«Медиастудия» узнаёт о ролике, когда обложка уже на сервере, а не раньше', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    let saved: () => void = () => {}
    const saveCover = vi.fn(() => new Promise<void>((resolve) => (saved = resolve)))
    const rename = vi.fn(async () => {})
    store.setDepsForTests({
      upload: up.upload as never,
      rename,
      firstFrame: async () => new Blob(['first']),
      saveCover,
    })
    const id = store.start(file())!
    await vi.waitFor(() => expect(store.jobs[0]!.cover?.source).toBe('first'))
    up.finish()
    await vi.waitFor(() => expect(saveCover).toHaveBeenCalledTimes(1))
    // Ролик загружен, но сервер ещё держит свою миниатюру — список не трогаем.
    expect(store.jobs[0]!.status).toBe('done')
    expect(store.serverChanges).toBe(0)

    saved()
    await vi.waitFor(() => expect(store.serverChanges).toBe(1))

    // Другая обложка после загрузки — снова, когда она дошла.
    store.setCover(id, new Blob(['own']), 'image')
    await vi.waitFor(() => expect(saveCover).toHaveBeenCalledTimes(2))
    expect(store.serverChanges).toBe(1)
    saved()
    await vi.waitFor(() => expect(store.serverChanges).toBe(2))

    // Новое название дошло до сервера — тоже.
    store.setTitle(id, 'Сочи, июль')
    await store.commitTitle(id)
    expect(store.serverChanges).toBe(3)
  })

  it('обложка не уходит на сервер — ролик всё равно появляется в списке, не позже чем через COVER_WAIT_MS', async () => {
    vi.useFakeTimers()
    try {
      const store = useVideoUploadsStore()
      const up = controllableUpload()
      const saveCover = vi.fn(() => new Promise<void>(() => {}))
      store.setDepsForTests({
        upload: up.upload as never,
        rename: vi.fn(),
        firstFrame: async () => new Blob(['first']),
        saveCover,
      })
      store.start(file())
      await vi.waitFor(() => expect(store.jobs[0]!.cover?.source).toBe('first'))
      up.finish()
      await vi.waitFor(() => expect(saveCover).toHaveBeenCalledTimes(1))
      // waitFor с поддельными часами сам двигает их понемногу — запас в секунду.
      await vi.advanceTimersByTimeAsync(COVER_WAIT_MS - 1_000)
      expect(store.serverChanges).toBe(0)
      await vi.advanceTimersByTimeAsync(1_000)
      expect(store.serverChanges).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('у звука кадров нет: своя картинка уходит на сервер, а без неё видна обложка сервера', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const firstFrame = vi.fn(async () => null)
    const saveCover = vi.fn(async () => {})
    const serverCover = vi.fn(async () => 'https://pt.host/lazy-static/previews/art.jpg')
    store.setDepsForTests({
      upload: up.upload as never,
      rename: vi.fn(),
      firstFrame,
      saveCover,
      serverCover,
    })
    const id = store.start(new File(['x'], 'song.mp3', { type: 'audio/mpeg' }))!
    expect(store.jobs[0]!.cover).toMatchObject({ audio: true, status: 'none' })
    expect(firstFrame).not.toHaveBeenCalled()

    up.finish({ ...RESULT, isAudio: true })
    await vi.waitFor(() => expect(store.jobs[0]!.cover?.source).toBe('server'))
    expect(store.jobs[0]!.cover?.url).toBe('https://pt.host/lazy-static/previews/art.jpg')
    expect(serverCover).toHaveBeenCalledWith({ host: 'pt.host', id: 'uuid1' })
    expect(saveCover).not.toHaveBeenCalled()

    store.setCover(id, new Blob(['album art']), 'image')
    await store.commitCover(id)
    expect(saveCover).toHaveBeenCalledTimes(1)
    expect(store.jobs[0]!.cover).toMatchObject({ source: 'image', status: 'saved' })
  })

  it('файл без MIME оказался звуком — сервер говорит об этом, кадров больше не ищем', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const saveCover = vi.fn(async () => {})
    store.setDepsForTests({
      upload: up.upload as never,
      rename: vi.fn(),
      firstFrame: async () => null,
      saveCover,
      serverCover: async () => null,
    })
    const id = store.start(new File(['x'], 'song.flac'))!
    expect(store.jobs[0]!.cover?.audio).toBe(false)
    up.finish({ ...RESULT, isAudio: true })
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    expect(store.jobs[0]!.cover?.audio).toBe(true)
    await store.commitCover(id)
    expect(saveCover).not.toHaveBeenCalled()
  })
})
