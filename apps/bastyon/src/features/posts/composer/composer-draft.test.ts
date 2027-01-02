import { compose, mocks, idb, ME, TEXT } from './composer-test-fixture'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { postDraftKey } from './post-draft'

describe('черновик', () => {
  it('текст сохраняется для своего аккаунта и поднимается при следующем открытии', () => {
    compose().onMessageInput('недописанный пост')
    expect(localStorage.getItem(postDraftKey(ME))).toBe('недописанный пост')
    expect(compose().message.value).toBe('недописанный пост')

    mocks.auth.getUserAddress = 'POther'
    expect(compose().message.value).toBe('')
  })

  it('аккаунт сменили при открытой форме — черновик остаётся тому, чья форма', () => {
    const c = compose()
    mocks.auth.getUserAddress = 'POther'
    c.onMessageInput('пишу от первого')
    expect(localStorage.getItem(postDraftKey(ME))).toBe('пишу от первого')
    expect(localStorage.getItem(postDraftKey('POther'))).toBeNull()
  })

  it('правка и репост черновик не трогают', () => {
    compose().onMessageInput('мой черновик')
    const edit = compose({ mode: 'edit', source: { txid: 'tx1', message: 'старый текст' } })
    edit.onMessageInput('исправленный текст')
    const repost = compose({ mode: 'repost', source: { txid: 'tx2', message: 'чужой пост' } })
    expect(repost.message.value).toBe('')
    expect(localStorage.getItem(postDraftKey(ME))).toBe('мой черновик')
  })
})

describe('черновик целиком: теги, картинки, опрос и настройки', () => {
  const FIELDS_KEY = `bastyon_post_draft_fields:${ME}`
  const IMAGES_KEY = `bastyon_post_draft_images:${ME}`
  const PNG = 'data:image/jpeg;base64,AAA'

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-09-29T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  /** Черновик прочитан, отложенная запись случилась. */
  const settle = () => vi.advanceTimersByTimeAsync(500)

  it('обложка хранится отдельно от фотографий поста и сбрасывается при очистке', async () => {
    const c = compose()
    await settle()
    mocks.images.value = [PNG]
    c.articleMode.value = true
    c.articleCover.value = 'data:image/jpeg;base64,BBB'
    await settle()
    const restored = compose()
    await settle()
    expect(restored.articleMode.value).toBe(true)
    expect(restored.articleCover.value).toBe('data:image/jpeg;base64,BBB')
    expect(mocks.setFromUrls).toHaveBeenCalledWith([PNG])
    restored.reset()
    await settle()
    expect(restored.articleCover.value).toBe('')
    expect(idb.store.has(IMAGES_KEY)).toBe(false)
  })

  it('очистка до ответа хранилища не восстанавливает старый черновик', async () => {
    idb.store.set(FIELDS_KEY, { tags: ['старый'] })
    idb.store.set(IMAGES_KEY, [PNG])
    const c = compose()
    c.reset()
    c.onMessageInput('Новая запись')
    await settle()
    expect(c.tags.value).toEqual([])
    expect(c.message.value).toBe('Новая запись')
    expect(mocks.setFromUrls).not.toHaveBeenCalled()
    expect(idb.store.size).toBe(0)
  })

  it('закрытие сохраняет готовые треки и последнюю правку названия', async () => {
    const scope = effectScope()
    const c = scope.run(() => compose())!
    await settle()
    const url = 'peertube://pt.example/u1/audio'
    c.audios.restore([{ url, title: 'Трек', duration: 60 }])
    await settle()
    c.audios.rename(c.audios.items.value[0]!.id, 'Финал')
    scope.stop()
    await settle()
    const next = compose()
    await settle()
    expect(next.audios.uploaded.value).toEqual([{ url, title: 'Финал', duration: 60 }])
  })
  it('всё, кроме текста, сохраняется и возвращается при следующем открытии', async () => {
    const c = compose()
    await settle()
    c.addTag('море')
    mocks.images.value = [PNG]
    c.visibility.value = '1'
    c.language.value = 'en'
    c.togglePoll(true)
    c.setPollTitle('Куда?')
    c.setPollOption(0, 'Юг')
    c.setPollOption(1, 'Север')
    c.setScheduledTime(1_900_000_000)
    c.setUploadedVideoUrl('peertube://pt101.pocketnet.app/uuid')
    c.onCaptionInput('Моё видео')
    await settle()

    expect(idb.store.get(FIELDS_KEY)).toMatchObject({
      caption: 'Моё видео',
      tags: ['море'],
      visibility: '1',
      language: 'en',
      poll: { active: true, title: 'Куда?', options: ['Юг', 'Север'] },
      scheduledTime: 1_900_000_000,
      videoUrl: 'peertube://pt101.pocketnet.app/uuid',
    })
    expect(idb.store.get(IMAGES_KEY)).toEqual([PNG])

    const again = compose()
    await settle()
    expect(again.tags.value).toEqual(['море'])
    expect(again.caption.value).toBe('Моё видео')
    expect(again.visibility.value).toBe('1')
    expect(again.language.value).toBe('en')
    expect(again.pollActive.value).toBe(true)
    expect(again.pollTitle.value).toBe('Куда?')
    expect(again.pollOptions.value).toEqual(['Юг', 'Север'])
    expect(again.scheduledTime.value).toBe(1_900_000_000)
    expect(again.uploadedVideoUrl.value).toBe('peertube://pt101.pocketnet.app/uuid')
    expect(mocks.setFromUrls).toHaveBeenCalledWith([PNG])
  })

  it('пост с готовым видео из «Моих видео»: видео прикреплено, название — заголовок, картинок черновика нет', async () => {
    idb.store.set(FIELDS_KEY, { caption: 'Старый заголовок', tags: ['старый'] })
    idb.store.set(IMAGES_KEY, [PNG])
    const c = compose({ video: { pointer: 'peertube://pt.host/uuid9', title: 'Сочи, июль' } })
    await settle()
    expect(c.uploadedVideoUrl.value).toBe('peertube://pt.host/uuid9')
    expect(c.caption.value).toBe('Сочи, июль')
    expect(c.tags.value).toEqual([])
    expect(mocks.setFromUrls).not.toHaveBeenCalled()
    // Правке и репосту готовое видео не подмешивается.
    const edit = compose({
      mode: 'edit',
      source: { txid: 'tx1', message: 'текст' },
      video: { pointer: 'peertube://pt.host/x', title: 'x' },
    })
    expect(edit.uploadedVideoUrl.value).toBe('')
  })

  it('время, которое уже прошло, не возвращается', async () => {
    idb.store.set(FIELDS_KEY, { tags: ['море'], scheduledTime: 1_700_000_000 })
    const c = compose()
    await settle()
    expect(c.tags.value).toEqual(['море'])
    expect(c.scheduledTime.value).toBe(0)
  })

  it('правки, сделанные до чтения черновика, важнее сохранённого', async () => {
    idb.store.set(FIELDS_KEY, { tags: ['старый'] })
    const c = compose()
    c.addTag('новый')
    await settle()
    expect(c.tags.value).toEqual(['новый'])
    expect(idb.store.get(FIELDS_KEY)).toMatchObject({ tags: ['новый'] })
  })

  it('картинки не переписываются, когда меняется только подпись или тег', async () => {
    const c = compose()
    await settle()
    mocks.images.value = [PNG]
    await settle()
    expect(idb.writes.get(IMAGES_KEY)).toBe(1)

    c.onCaptionInput('подпись')
    c.addTag('море')
    await settle()
    expect(idb.writes.get(IMAGES_KEY)).toBe(1)
    expect(idb.store.get(FIELDS_KEY)).toMatchObject({ caption: 'подпись', tags: ['море'] })
  })

  it('закрыли окно сразу после правки — черновик записан, не дожидаясь паузы', async () => {
    const scope = effectScope()
    const c = scope.run(() => compose())!
    await settle()
    c.addTag('море')
    scope.stop()
    await vi.advanceTimersByTimeAsync(0)
    expect(idb.store.get(FIELDS_KEY)).toMatchObject({ tags: ['море'] })
  })

  it('«Очистить» стирает текст, поля и картинки; пустой форме очищать нечего', async () => {
    const c = compose()
    await settle()
    expect(c.canReset.value).toBe(false)
    c.onMessageInput(TEXT)
    expect(c.canReset.value).toBe(true)
    c.addTag('море')
    mocks.images.value = [PNG]
    await settle()
    expect(idb.store.size).toBe(2)

    c.reset()
    await settle()
    expect(idb.store.size).toBe(0)
    expect(localStorage.getItem(postDraftKey(ME))).toBeNull()
    expect(c.canReset.value).toBe(false)

    const again = compose()
    await settle()
    expect(again.message.value).toBe('')
    expect(again.tags.value).toEqual([])
  })

  it('правка и репост черновик не читают и не пишут', async () => {
    idb.store.set(FIELDS_KEY, { tags: ['черновик'] })
    const edit = compose({
      mode: 'edit',
      source: { txid: 'tx-old', message: TEXT, tags: ['море'], settings: { f: '0' } },
    })
    await settle()
    expect(edit.tags.value).toEqual(['море'])
    expect(edit.canReset.value).toBe(false)
    edit.addTag('лето')
    await settle()
    expect(idb.store.get(FIELDS_KEY)).toEqual({ tags: ['черновик'] })

    const repost = compose({ mode: 'repost', source: { txid: 'tx-orig' } })
    await settle()
    expect(repost.tags.value).toEqual([])
    expect(idb.writes.size).toBe(0)
  })

  it('«Поделиться в Bastyon» из приложения: заготовка в форме, черновик человека цел', async () => {
    localStorage.setItem(postDraftKey(ME), 'Мой черновик')
    idb.store.set(FIELDS_KEY, { tags: ['черновик'] })
    idb.store.set(IMAGES_KEY, [PNG])
    const share = {
      message: 'Велосипед\n\nhttps://bastyon.com/application?id=x',
      images: ['https://img.test/1.jpg'],
      tags: ['sale', 'Barteron'],
    }
    const c = compose({ share })
    await settle()
    expect(c.message.value).toBe(share.message)
    expect(c.tags.value).toEqual(['sale', 'Barteron'])
    expect(mocks.setFromUrls).toHaveBeenCalledWith(['https://img.test/1.jpg'])
    expect(mocks.setFromUrls).not.toHaveBeenCalledWith([PNG])

    // Правки такой формы в черновик не пишутся, публикация его не стирает.
    c.onMessageInput('Другой текст про велосипед, почти новый, забирать в центре')
    c.addTag('bike')
    await settle()
    await c.publish()
    await settle()
    expect(idb.writes.size).toBe(0)
    expect(idb.store.get(FIELDS_KEY)).toEqual({ tags: ['черновик'] })
    expect(localStorage.getItem(postDraftKey(ME))).toBe('Мой черновик')
  })
})
