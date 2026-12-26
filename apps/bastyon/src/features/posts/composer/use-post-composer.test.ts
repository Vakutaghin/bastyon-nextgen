import { compose, fillValidPost, flush, mocks, ME, TEXT } from './composer-test-fixture'
import { describe, expect, it, vi } from 'vitest'
import { UserError } from '@/helpers/common/user-error'
import { ImageUploadError } from '@/services/image-upload-service'
import { readRecentPostTags } from './recent-post-tags'
import { postDraftKey } from './post-draft'
import { prefetchFeeUnspents } from '@/blockchain/core/transactions/unspents-manager'

describe('публикация', () => {
  it('отмена отправки, если время публикации истекло во время загрузки', async () => {
    const c = compose()
    fillValidPost(c)
    const now = Date.now()
    c.setScheduledTime(Math.floor(now / 1000) + 60)
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    mocks.uploadImages.mockImplementationOnce(async () => {
      clock.mockReturnValue(now + 61000)
      return []
    })
    try {
      await c.publish()
    } finally {
      clock.mockRestore()
    }
    expect(mocks.sendPost).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalled()
    expect(c.message.value).toBe(TEXT)
  })
  it('репост сохраняет фото, указатель PeerTube остается в тексте', async () => {
    const c = compose({ mode: 'repost', source: { txid: 'source' } })
    const message = 'peertube://video.example.org/test'
    c.onMessageInput(message)
    mocks.images.value = ['data:image/jpeg;base64,AAA']
    await c.publish()
    const sent = mocks.sendPost.mock.calls[0]![0]
    expect(sent).toMatchObject({ message, txidRepost: 'source', images: ['https://img/0.jpg'] })
    expect(sent.url).toBeUndefined()
  })
  it('смена аккаунта во время загрузки картинок отменяет отправку', async () => {
    const c = compose()
    fillValidPost(c)
    mocks.images.value = ['data:image/jpeg;base64,AAA']
    mocks.uploadImages.mockImplementationOnce(async () => {
      mocks.auth.getUserAddress = 'POther'
      return ['https://img.example/1']
    })
    await c.publish()
    expect(mocks.uploadImages).toHaveBeenCalledOnce()
    expect(mocks.sendPost).not.toHaveBeenCalled()
    expect(c.videoAuth()).toBeNull()
    expect(c.submitting.value).toBe(false)
    expect(localStorage.getItem(postDraftKey(ME))).toBe(TEXT)
  })
  it('ответ отправителя после смены аккаунта не меняет новую сессию', async () => {
    const onPublished = vi.fn()
    const c = compose({ onPublished })
    fillValidPost(c)
    mocks.sendPost.mockImplementationOnce(async () => {
      mocks.auth.getUserAddress = 'POther'
      return 'tx'
    })
    await c.publish()
    expect(mocks.sendPost).toHaveBeenCalledOnce()
    expect(mocks.addPending).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).not.toHaveBeenCalled()
    expect(onPublished).not.toHaveBeenCalled()
  })
  it('при публикации статьи не загружает скрытые картинки из режима поста', async () => {
    const c = compose()
    mocks.images.value = ['data:image/jpeg;base64,AAA']
    c.articleMode.value = true
    c.onCaptionInput('Статья')
    c.onArticleChange({ blocks: [{ type: 'paragraph', data: { text: TEXT } }] })
    c.addTag('море')
    await c.publish()
    expect(mocks.uploadImages).toHaveBeenCalledWith([])
    expect(mocks.sendPost.mock.calls[0]![0].images).toEqual([])
  })
  it('монеты на комиссию запрашиваются, пока пишется пост', () => {
    vi.mocked(prefetchFeeUnspents).mockClear()
    compose()
    expect(prefetchFeeUnspents).toHaveBeenCalledWith(ME)
  })

  it('гостя просит войти и ничего не отправляет', async () => {
    mocks.auth.isUserAuthenticated = false
    const c = compose()
    fillValidPost(c)
    await c.publish()
    expect(mocks.openAuthModal).toHaveBeenCalledWith('login')
    expect(mocks.sendPost).not.toHaveBeenCalled()
  })

  it('аккаунт сменили при открытой форме — от имени нового не публикует', async () => {
    const c = compose()
    fillValidPost(c)
    mocks.auth.getUserAddress = 'PSomeoneElse'
    await c.publish()
    expect(mocks.sendPost).not.toHaveBeenCalled()
    expect(mocks.addPending).not.toHaveBeenCalled()
  })

  it('невалидный пост: тост с причиной, без отправки', async () => {
    const c = compose()
    c.onMessageInput(TEXT)
    await c.publish()
    expect(mocks.toastError).toHaveBeenCalledWith({ message: 'postMsg.validation.tags' })
    expect(mocks.sendPost).not.toHaveBeenCalled()
    expect(c.validationError.value).toBe('tags')
    expect(c.canPublish.value).toBe(false)
  })

  it('недобитый тег без Enter тоже уходит с постом', async () => {
    const c = compose()
    c.onMessageInput(TEXT)
    c.tagInput.value = 'путешествия'
    // Тег на экране набран — кнопка не серая, хотя Enter не нажимали.
    expect(c.validationError.value).toBeNull()
    expect(c.canPublish.value).toBe(true)
    await c.publish()
    expect(mocks.sendPost.mock.calls[0]![0].tags).toEqual(['путешествия'])
  })

  it('правка: хэштеги опубликованного текста теги не добавляют, новый — добавляет', async () => {
    const c = compose({
      mode: 'edit',
      source: {
        txid: 'tx-old',
        message: 'Были на #море и в горах',
        tags: ['отпуск', 'крипта_пкоин'],
        settings: { f: '0' },
      },
    })
    expect(c.tags.value).toEqual(['отпуск', 'крипта_пкоин'])
    c.onMessageInput('Были на #море, и в горах, и в #лес')
    expect(c.tags.value).toEqual(['отпуск', 'крипта_пкоин', 'лес'])
  })

  it('правка поста прежнего Bastyon: тегов больше пяти — можно сохранить', async () => {
    const c = compose({
      mode: 'edit',
      source: {
        txid: 'tx-old',
        message: TEXT,
        tags: Array.from({ length: 12 }, (_, i) => `t${i}`),
        settings: { f: '0' },
      },
    })
    expect(c.validationError.value).toBeNull()
  })

  it('репост и статья: решётка в тексте тегов не добавляет', async () => {
    const repost = compose({ mode: 'repost', source: { txid: 'tx-old', message: TEXT } })
    repost.onMessageInput('Смотрите #море')
    await repost.publish()
    expect(mocks.sendPost.mock.calls[0]![0]).toMatchObject({
      message: 'Смотрите #море',
      tags: [],
    })

    const c = compose()
    c.onMessageInput('Черновик с #море')
    expect(c.tags.value).toEqual(['море'])
    c.removeTag('море')
    c.articleMode.value = true
    c.onMessageInput('Черновик с #море и #горы')
    expect(c.tags.value).toEqual([])
    expect(c.validationError.value).toBe('empty')
    c.onCaptionInput('Заголовок')
    expect(c.validationError.value).toBe('tags')
  })

  it('успех: картинки загружены до транзакции, pending-пост, тост, сброс, лента обновлена', async () => {
    const onPublished = vi.fn()
    const c = compose({ onPublished })
    fillValidPost(c)
    mocks.images.value = ['data:image/jpeg;base64,AAA']
    c.setScheduledTime(1_900_000_000)
    await c.publish()

    expect(mocks.uploadImages).toHaveBeenCalledWith(['data:image/jpeg;base64,AAA'])
    const sent = mocks.sendPost.mock.calls[0]![0]
    expect(sent).toMatchObject({
      message: TEXT,
      tags: ['море'],
      images: ['https://img/0.jpg'],
      language: 'ru',
      settings: { f: '0', t: 1_900_000_000 },
    })
    expect(sent.txidEdit).toBeUndefined()

    expect(mocks.addPending).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'tx-new',
        address: ME,
        message: TEXT,
        images: ['https://img/0.jpg'],
        tags: ['море'],
        type: 'share',
      })
    )
    // Отложенный пост ждёт блока от своего времени, а не от отправки.
    const pending = mocks.addPending.mock.calls[0]![0]
    expect(pending.scheduledAt).toBe(1_900_000_000_000)
    expect(pending.expiresAt).toBe(1_900_000_000_000 + 60_000)

    expect(mocks.toastSuccess).toHaveBeenCalledWith({ message: 'postMsg.publishSuccess' })
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['feed'] })
    expect(onPublished).toHaveBeenCalledWith('tx-new')
    expect(c.message.value).toBe('')
    expect(c.tags.value).toEqual([])
    expect(c.scheduledTime.value).toBe(0)
    expect(mocks.clearImages).toHaveBeenCalled()
    expect(localStorage.getItem(postDraftKey(ME))).toBeNull()
    expect(c.submitting.value).toBe(false)
  })

  it('правка уходит с txidEdit и не создаёт новый pending-пост', async () => {
    const c = compose({
      mode: 'edit',
      source: { txid: 'tx-old', message: TEXT, tags: ['море'], settings: { f: '2' } },
    })
    await c.publish()
    const sent = mocks.sendPost.mock.calls[0]![0]
    expect(sent.txidEdit).toBe('tx-old')
    expect(sent.settings.f).toBe('2')
    expect(mocks.addPending).not.toHaveBeenCalled()
  })

  it('репост уходит с txidRepost и без тегов', async () => {
    const c = compose({ mode: 'repost', source: { txid: 'tx-orig' } })
    await c.publish()
    expect(mocks.sendPost.mock.calls[0]![0].txidRepost).toBe('tx-orig')
  })

  it('отказ сети: тост с причиной, форма не сбрасывается', async () => {
    mocks.sendPost.mockRejectedValue(new UserError('Дневной лимит постов исчерпан'))
    const c = compose()
    fillValidPost(c)
    await c.publish()
    expect(readRecentPostTags(ME, 'ru')).toEqual([])
    expect(mocks.toastError).toHaveBeenCalledWith({ message: 'Дневной лимит постов исчерпан' })
    expect(c.message.value).toBe(TEXT)
    expect(c.submitting.value).toBe(false)
    expect(mocks.addPending).not.toHaveBeenCalled()
  })

  it('ни один сервер не ответил — тост словами, а не «All RPC servers failed»', async () => {
    mocks.sendPost.mockRejectedValue(
      Object.assign(new Error('All RPC servers failed. Last error: Request canceled'), {
        allErrors: [new Error('Request canceled')],
      })
    )
    const c = compose()
    fillValidPost(c)
    await c.publish()
    expect(mocks.toastError).toHaveBeenCalledWith({ message: 'common.networkUnavailable' })
  })

  it('картинка не загрузилась: понятный тост, коды причин строкой ниже, пост не отправлен', async () => {
    mocks.uploadImages.mockRejectedValue(
      new ImageUploadError(['peertube: peertube_image_token_400', 'up1: up1_timeout'])
    )
    const c = compose()
    fillValidPost(c)
    mocks.images.value = ['data:image/jpeg;base64,AAA']
    await c.publish()
    expect(mocks.toastError).toHaveBeenCalledWith({
      message: 'postMsg.errImageUpload',
      description: 'peertube: peertube_image_token_400; up1: up1_timeout',
    })
    expect(mocks.sendPost).not.toHaveBeenCalled()
    expect(c.message.value).toBe(TEXT)
    expect(c.submitting.value).toBe(false)
  })

  it('второй вызов, пока идёт первая публикация, ничего не отправляет', async () => {
    let finish: (txid: string) => void = () => {}
    mocks.sendPost.mockImplementation(() => new Promise<string>((resolve) => (finish = resolve)))
    const c = compose()
    fillValidPost(c)
    const first = c.publish()
    await flush()
    expect(c.submitting.value).toBe(true)

    await c.publish()
    expect(mocks.uploadImages).toHaveBeenCalledTimes(1)
    expect(mocks.sendPost).toHaveBeenCalledTimes(1)

    finish('tx-new')
    await first
    expect(c.submitting.value).toBe(false)
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1)
  })

  it('отложенное время 0 или 1 означает «сразу»', () => {
    const c = compose()
    c.setScheduledTime(1)
    expect(c.scheduledTime.value).toBe(0)
    c.setScheduledTime(-5)
    expect(c.scheduledTime.value).toBe(0)
  })
})
