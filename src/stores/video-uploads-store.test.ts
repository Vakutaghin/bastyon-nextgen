// Загрузки видео живут в сторе, а не в окне: идут, пока человек ходит по
// приложению; сжатие на компьютере — шагом перед загрузкой; отмена, повтор с
// места обрыва; название, дописанное во время загрузки, уходит на сервер.

import { describe, expect, it, vi } from 'vitest'
import { mocks, file, RESULT, controllableUpload } from '@/stores/video-uploads/fixtures'
import { useVideoUploadsStore } from '@/stores/video-uploads-store'
import type { CompressOutcome } from '@/features/media/compress-for-upload'
import { PeertubeUploadError } from '@/services/peertube/peertube-upload'
describe('video-uploads-store', () => {
  it('загрузка идёт в фоне: прогресс, затем указатель для поста', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    store.setDepsForTests({ upload: up.upload as never, rename: vi.fn() })
    const id = store.start(file())!
    const job = store.jobs[0]!
    expect(job).toMatchObject({ id, status: 'uploading', title: 'Отпуск 2026', progress: 0 })
    expect(up.upload).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Отпуск 2026', address: 'PMe' })
    )
    // Окно закрыли — загрузка не прерывается.
    store.openDialog(id)
    store.closeDialog()
    up.progress(42.4)
    expect(store.jobs[0]!.progress).toBe(42)
    up.finish()
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    expect(store.jobs[0]!.result).toEqual(RESULT)
    expect(store.activeJobs).toHaveLength(0)
  })

  it('не вошли — открывается вход, загрузка не начинается', () => {
    mocks.auth.getKeyPair = null
    const store = useVideoUploadsStore()
    const upload = vi.fn()
    store.setDepsForTests({ upload: upload as never })
    expect(store.start(file())).toBeNull()
    expect(mocks.openAuthModal).toHaveBeenCalledWith('login')
    expect(upload).not.toHaveBeenCalled()
  })

  it('сжатие на компьютере — шаг перед загрузкой; грузится сжатый файл', async () => {
    const store = useVideoUploadsStore()
    const compressed = file('Отпуск 2026.mp4', 10)
    const compress = vi.fn(async (_f: File, o: { onProgress: (p: number) => void }) => {
      o.onProgress(50)
      return { file: compressed, skipped: null }
    })
    const up = controllableUpload()
    store.setDepsForTests({ upload: up.upload as never, compress, rename: vi.fn() })
    store.start(file('Отпуск 2026.mov'), { compress: true })
    expect(store.jobs[0]!.status).toBe('compressing')
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('uploading'))
    expect(up.upload.mock.calls[0]![0]).toMatchObject({ file: compressed })
    expect(store.jobs[0]!.compressSkipped).toBeNull()
  })

  it('сжимать не стоило — грузится исходный файл, причина видна', async () => {
    const store = useVideoUploadsStore()
    const original = file('Кот.mp4', 10)
    const compress = vi.fn(async (f: File) => ({ file: f, skipped: 'small' as const }))
    const up = controllableUpload()
    store.setDepsForTests({ upload: up.upload as never, compress, rename: vi.fn() })
    store.start(original, { compress: true })
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('uploading'))
    expect(up.upload.mock.calls[0]![0]).toMatchObject({ file: original })
    expect(store.jobs[0]!.compressSkipped).toBe('small')
  })

  it('отмена: загрузка прерывается и пропадает из списка; во время сжатия — сжатие этого видео', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const compress = vi.fn(
      (_f: File, _o: { signal: AbortSignal }) => new Promise<CompressOutcome>(() => {})
    )
    store.setDepsForTests({ upload: up.upload as never, compress })
    const uploading = store.start(file())!
    const signal = (up.upload.mock.calls[0]![0] as unknown as { signal: AbortSignal }).signal
    store.cancel(uploading)
    expect(signal.aborted).toBe(true)
    expect(store.jobs).toHaveLength(0)

    const compressing = store.start(file(), { compress: true })!
    const other = store.start(file(), { compress: true })!
    store.cancel(compressing)
    expect(compress.mock.calls[0]![1].signal.aborted).toBe(true)
    expect(compress.mock.calls[1]![1].signal.aborted).toBe(false)
    expect(store.jobs.map((j) => j.id)).toEqual([other])
  })

  it('сжатие ждёт очереди, пока FFmpeg занят другим видео', async () => {
    const store = useVideoUploadsStore()
    let begin: () => void = () => {}
    const compress = vi.fn(
      (_f: File, o: { onStart?: () => void }) =>
        new Promise<CompressOutcome>(() => {
          begin = () => o.onStart?.()
        })
    )
    store.setDepsForTests({ upload: controllableUpload().upload as never, compress })
    store.start(file(), { compress: true })
    expect(store.jobs[0]).toMatchObject({ status: 'compressing', waiting: true })
    begin()
    expect(store.jobs[0]!.waiting).toBe(false)
  })

  it('сбой — понятная причина; «Повторить» продолжает тем же файлом, без нового сжатия', async () => {
    const store = useVideoUploadsStore()
    const compress = vi.fn(async () => ({ file: file('a.mp4', 5), skipped: null }))
    const upload = vi
      .fn()
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockResolvedValueOnce(RESULT)
    store.setDepsForTests({ upload, compress, rename: vi.fn() })
    const id = store.start(file(), { compress: true })!
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('error'))
    expect(store.jobs[0]!.error).toBe('postComposer.videoErrNetwork')
    store.retry(id)
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    expect(compress).toHaveBeenCalledTimes(1)
    expect(upload.mock.calls[1]![0].file).toBe(upload.mock.calls[0]![0].file)
  })

  it('отмена изнутри транспорта — не ошибка', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    store.setDepsForTests({ upload: up.upload as never })
    store.start(file())
    up.fail(new PeertubeUploadError('cancelled', { cancelled: true }))
    await Promise.resolve()
    await Promise.resolve()
    expect(store.jobs[0]!.status).toBe('uploading')
  })

  it('название дописали во время загрузки — после неё видео переименовывается на сервере', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const rename = vi.fn(async () => {})
    store.setDepsForTests({ upload: up.upload as never, rename })
    const id = store.start(file())!
    store.setTitle(id, 'Сочи, июль')
    up.finish()
    await vi.waitFor(() =>
      expect(rename).toHaveBeenCalledWith({
        host: 'pt.host',
        id: 'uuid1',
        name: 'Сочи, июль',
        accessToken: 'AT',
      })
    )
    // Имя не менялось — второго запроса нет.
    await store.commitTitle(id)
    expect(rename).toHaveBeenCalledTimes(1)
  })

  it('название правят, когда загрузка начинается: недописанное не уходит — сервер отказал бы', async () => {
    const store = useVideoUploadsStore()
    let finish: () => void = () => {}
    const compress = vi.fn(
      () =>
        new Promise<CompressOutcome>((resolve) => {
          finish = () => resolve({ file: file('Отпуск 2026.mp4', 10), skipped: null })
        })
    )
    const up = controllableUpload()
    const rename = vi.fn(async () => {})
    store.setDepsForTests({ upload: up.upload as never, compress, rename })
    const id = store.start(file(), { compress: true })!
    // Пока сжимается, человек стёр название и начал своё.
    store.setTitle(id, 'Н')
    finish()
    await vi.waitFor(() => expect(up.upload).toHaveBeenCalled())
    expect(up.upload).toHaveBeenCalledWith(expect.objectContaining({ name: 'Отпуск 2026' }))
    // Так и не дописал — переименовывать нечем.
    up.finish()
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    await store.commitTitle(id)
    expect(rename).not.toHaveBeenCalled()
    // Дописал — уходит.
    store.setTitle(id, 'Новое')
    await store.commitTitle(id)
    expect(rename).toHaveBeenCalledWith(expect.objectContaining({ name: 'Новое' }))
  })

  it('длинное имя файла сразу обрезано до 120 знаков — и в поле, и на сервер', () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    store.setDepsForTests({ upload: up.upload as never, rename: vi.fn() })
    store.start(file(`${'я'.repeat(200)}.mp4`))
    const expected = `${'я'.repeat(119)}…`
    expect(store.jobs[0]!.title).toBe(expected)
    expect(up.upload).toHaveBeenCalledWith(expect.objectContaining({ name: expected }))
  })

  it('сбой с ответом сервера — причина в console.error (оттуда — в сведения для поддержки)', async () => {
    const store = useVideoUploadsStore()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const upload = vi.fn().mockRejectedValueOnce(
      new PeertubeUploadError('peertube_chunk_403', {
        status: 403,
        reason: 'Refused local video',
      })
    )
    store.setDepsForTests({ upload, rename: vi.fn() })
    store.start(file())
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('error'))
    expect(store.jobs[0]!.error).toBe('postComposer.videoErrGenericDetail')
    expect(spy).toHaveBeenCalledWith(
      '[video-uploads]',
      'upload failed:',
      'peertube_chunk_403: Refused local video'
    )
    spy.mockRestore()
  })

  it('плашку закрыли: законченные уходят, идущие продолжаются', async () => {
    const store = useVideoUploadsStore()
    const done = controllableUpload()
    store.setDepsForTests({ upload: done.upload as never, rename: vi.fn() })
    store.start(file('a.mp4'))
    done.finish()
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    const running = controllableUpload()
    store.setDepsForTests({ upload: running.upload as never })
    store.start(file('b.mp4'))
    store.hidePanel()
    expect(store.jobs.map((j) => j.fileName)).toEqual(['b.mp4'])
    expect(store.panelHidden).toBe(true)
  })

  it('после закрытия панели позволяет повторить передачу того же файла', async () => {
    const store = useVideoUploadsStore()
    const original = file()
    const upload = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(RESULT)
    store.setDepsForTests({ upload, rename: vi.fn() })
    const id = store.start(original)!
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('error'))
    store.panelCollapsed = true
    store.hidePanel()
    expect(store.panelHidden).toBe(true)
    store.showPanel()
    expect(store.panelCollapsed).toBe(false)
    expect(store.panelHidden).toBe(false)
    expect(store.fileOf(id)).toBe(original)
    store.retry(id)
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    expect(upload).toHaveBeenCalledTimes(2)
  })

  it('сменили аккаунт посреди сжатия: ролик уходит в канал начавшего, новому не виден', async () => {
    const store = useVideoUploadsStore()
    let compressed: (o: CompressOutcome) => void = () => {}
    const compress = vi.fn(() => new Promise<CompressOutcome>((resolve) => (compressed = resolve)))
    const up = controllableUpload()
    const rename = vi.fn(async () => {})
    store.setDepsForTests({ upload: up.upload as never, compress, rename })
    const id = store.start(file('Отпуск.mov'), { compress: true })!
    store.openDialog(id)

    mocks.auth.getKeyPair = { privateKey: 'other' }
    mocks.auth.getUserAddress = 'POther'
    store.attach('POther')
    expect(store.jobs).toHaveLength(0)
    expect(store.dialogOpen).toBe(false)

    compressed({ file: file('Отпуск.mp4', 10), skipped: null })
    await vi.waitFor(() => expect(up.upload).toHaveBeenCalled())
    expect(up.upload.mock.calls[0]![0]).toMatchObject({
      address: 'PMe',
      keyPair: { privateKey: 'k' },
    })
    // Название, дописанное во время загрузки, сервер получает от того же аккаунта.
    store.setTitle(id, 'Отпуск на море')
    up.finish()
    await vi.waitFor(() => expect(rename).toHaveBeenCalled())
    expect(mocks.ensureToken).toHaveBeenCalledWith(expect.objectContaining({ address: 'PMe' }))
    expect(store.jobs).toHaveLength(0)

    // Вернулись на начавший аккаунт — его загрузка снова видна.
    store.attach('PMe')
    expect(store.jobs.map((j) => [j.id, j.status])).toEqual([[id, 'done']])
  })

  it('аккаунт ушёл с устройства — его загрузки отменяются, чужие идут', () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    store.setDepsForTests({ upload: up.upload as never, rename: vi.fn() })
    const mine = store.start(file('Моё.mp4'))!
    mocks.auth.getUserAddress = 'POther'
    store.attach('POther')
    const other = store.start(file('Чужое.mp4'))!

    store.forgetAccount('PMe')
    store.attach('PMe')
    expect(store.jobs.find((j) => j.id === mine)).toBeUndefined()
    store.attach('POther')
    expect(store.jobs.map((j) => j.id)).toEqual([other])

    store.forgetAccount(null)
    expect(store.jobs).toHaveLength(0)
  })
})
