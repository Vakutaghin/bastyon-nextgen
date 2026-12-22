import { describe, expect, it, vi } from 'vitest'
import { mocks, file, RESULT, controllableUpload } from '@/stores/video-uploads/fixtures'
import { useVideoUploadsStore } from '@/stores/video-uploads-store'
import { UserError } from '@/helpers/common/user-error'
import { validatePost } from '@/features/posts/validate-post'
describe('пост к ролику', () => {
  it('смена автора во время сохранения обложки откладывает отправку до возврата', async () => {
    const store = useVideoUploadsStore()
    let saved!: () => void
    const send = vi.fn(async () => 'tx')
    store.setDepsForTests({
      upload: vi.fn(async () => RESULT) as never,
      send,
      firstFrame: async () => new Blob(['frame']),
      saveCover: () =>
        new Promise<void>((resolve) => {
          saved = resolve
        }),
    })
    const id = store.start(file())!
    store.updatePost(id, { tags: ['test'] })
    store.publish(id)
    await vi.waitFor(() => expect(store.jobs[0]?.cover?.status).toBe('saving'))
    const job = store.jobs[0]!
    mocks.auth.getUserAddress = 'POther'
    store.attach('POther')
    saved()
    await vi.waitFor(() => expect(job.postStatus).toBe('waiting'))
    expect(send).not.toHaveBeenCalled()
    mocks.auth.getUserAddress = 'PMe'
    store.attach('PMe')
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
  })
  it('монеты на комиссию — заранее: при открытии окна и когда ролик загрузился', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const prefetchFee = vi.fn()
    store.setDepsForTests({ upload: up.upload as never, rename: vi.fn(), prefetchFee })
    store.openDialog()
    expect(prefetchFee).toHaveBeenCalledWith('PMe')
    store.start(file())
    prefetchFee.mockClear()
    up.finish()
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    expect(prefetchFee).toHaveBeenCalledWith('PMe')
  })

  it('«Опубликовать» во время загрузки — пост уходит сам, когда ролик загрузился', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const send = vi.fn(async () => 'tx1')
    store.setDepsForTests({ upload: up.upload as never, rename: vi.fn(), send })
    const id = store.start(file())!
    // Тег «море» набран, но не добавлен: с постом он тоже уходит.
    store.updatePost(id, { message: ' Смотрите ', tags: ['отпуск'], tagInput: 'Море' })
    store.publish(id)
    expect(store.jobs[0]!.postStatus).toBe('waiting')
    expect(send).not.toHaveBeenCalled()

    up.finish()
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        caption: 'Отпуск 2026',
        message: 'Смотрите',
        url: RESULT.pointer,
        tags: ['отпуск', 'море'],
        language: 'ru',
        settings: { f: '0' },
      })
    )
    await vi.waitFor(() => expect(store.jobs).toHaveLength(0))
    expect(mocks.track).toHaveBeenCalledWith(
      expect.objectContaining({ url: RESULT.pointer }),
      'tx1'
    )
    expect(mocks.toastSuccess).toHaveBeenCalled()
  })

  it('ролик уже загружен — пост уходит сразу, но после обложки', async () => {
    const store = useVideoUploadsStore()
    let saved: () => void = () => {}
    const send = vi.fn(async () => 'tx1')
    store.setDepsForTests({
      upload: vi.fn(async () => RESULT) as never,
      rename: vi.fn(),
      send,
      firstFrame: async () => new Blob(['first'], { type: 'image/jpeg' }),
      saveCover: vi.fn(() => new Promise<void>((resolve) => (saved = resolve))),
    })
    const id = store.start(file())!
    await vi.waitFor(() => expect(store.jobs[0]!.cover?.status).toBe('saving'))
    store.updatePost(id, { tags: ['отпуск'] })
    store.openDialog(id)
    store.publish(id)
    await Promise.resolve()
    expect(store.jobs[0]!.postStatus).toBe('sending')
    expect(send).not.toHaveBeenCalled()
    saved()
    await vi.waitFor(() => expect(send).toHaveBeenCalled())
    await vi.waitFor(() => expect(store.dialogOpen).toBe(false))
  })

  it('«Не публиковать» до конца загрузки — ролик загружается, пост не уходит', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const send = vi.fn(async () => 'tx1')
    store.setDepsForTests({ upload: up.upload as never, rename: vi.fn(), send })
    const id = store.start(file())!
    store.updatePost(id, { tags: ['отпуск'] })
    store.publish(id)
    store.cancelPublish(id)
    up.finish()
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    await Promise.resolve()
    expect(send).not.toHaveBeenCalled()
    expect(store.jobs[0]!.postStatus).toBe('none')
  })

  it('сеть не приняла пост — причина видна, ролик остаётся, «Опубликовать» ещё раз', async () => {
    const store = useVideoUploadsStore()
    const send = vi
      .fn()
      .mockRejectedValueOnce(new UserError('Суточный лимит постов исчерпан'))
      .mockResolvedValueOnce('tx2')
    store.setDepsForTests({ upload: vi.fn(async () => RESULT) as never, rename: vi.fn(), send })
    const id = store.start(file())!
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    store.updatePost(id, { tags: ['отпуск'] })
    store.publish(id)
    await vi.waitFor(() => expect(store.jobs[0]!.postStatus).toBe('error'))
    expect(store.jobs[0]!.postError).toBe('Суточный лимит постов исчерпан')
    expect(mocks.toastError).toHaveBeenCalled()

    store.publish(id)
    await vi.waitFor(() => expect(store.jobs).toHaveLength(0))
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('ни один сервер не ответил — словами, а не «All RPC servers failed»', async () => {
    const store = useVideoUploadsStore()
    const failed = Object.assign(
      new Error('All RPC servers failed. Last error: Request canceled'),
      { allErrors: [new Error('Request canceled')] }
    )
    const send = vi.fn().mockRejectedValueOnce(failed)
    store.setDepsForTests({ upload: vi.fn(async () => RESULT) as never, rename: vi.fn(), send })
    const id = store.start(file())!
    await vi.waitFor(() => expect(store.jobs[0]!.status).toBe('done'))
    store.updatePost(id, { tags: ['отпуск'] })
    store.publish(id)
    await vi.waitFor(() => expect(store.jobs[0]!.postStatus).toBe('error'))
    // Переводы здесь подменены: t отдаёт ключ («Сеть Bastyon не отвечает…»).
    expect(store.jobs[0]!.postError).toBe('common.networkUnavailable')
  })

  it('ролик загрузился под другим аккаунтом — пост ждёт, пока вернутся на автора', async () => {
    const store = useVideoUploadsStore()
    const up = controllableUpload()
    const send = vi.fn(async () => 'tx1')
    store.setDepsForTests({ upload: up.upload as never, rename: vi.fn(), send })
    const id = store.start(file())!
    store.updatePost(id, { tags: ['отпуск'] })
    store.publish(id)

    mocks.auth.getUserAddress = 'POther'
    store.attach('POther')
    up.finish()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(send).not.toHaveBeenCalled()

    mocks.auth.getUserAddress = 'PMe'
    store.attach('PMe')
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(store.jobs.find((j) => j.id === id)).toBeUndefined()
  })

  it('пока ролик грузится, пост проверяется как видео: без названия и тегов — нельзя', () => {
    const store = useVideoUploadsStore()
    store.setDepsForTests({ upload: (() => new Promise(() => {})) as never })
    const id = store.start(file())!
    expect(store.postFor(id)!.url).toMatch(/^peertube:\/\/uploading\//)
    expect(validatePost(store.postFor(id)!)).toBe('tags')
    store.updatePost(id, { tagInput: 'отпуск' })
    expect(validatePost(store.postFor(id)!)).toBeNull()
    store.updatePost(id, { message: 'Смотрите' })
    store.setTitle(id, '  ')
    expect(validatePost(store.postFor(id)!)).toBe('videoCaption')

    const audio = store.start(new File(['x'], 'Песня.mp3', { type: 'audio/mpeg' }))!
    expect(store.postFor(audio)!.url).toMatch(/\/audio$/)
  })
})
