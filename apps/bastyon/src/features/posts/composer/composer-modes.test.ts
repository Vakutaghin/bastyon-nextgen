import { createPinia, setActivePinia } from 'pinia'
import { compose, fillValidPost, flush, mocks, ME, TEXT } from './composer-test-fixture'
import { describe, expect, it } from 'vitest'

describe('режимы', () => {
  it('создание: язык интерфейса, публичный пост, кнопка «Опубликовать»', () => {
    const c = compose()
    expect(c.language.value).toBe('ru')
    expect(c.visibility.value).toBe('0')
    expect(c.publishLabel.value).toBe('postComposer.publish')
  })

  it('правка: текст, заголовок, теги, картинки, видимость, язык и ссылка оригинала (V36)', () => {
    const c = compose({
      mode: 'edit',
      source: {
        txid: 'tx-old',
        message: 'Текст поста',
        caption: 'Заголовок',
        tags: ['a', 'b'],
        images: ['https://img/old.jpg'],
        url: 'peertube://host/uuid',
        language: 'en',
        settings: { f: '1' },
      },
    })
    expect(c.message.value).toBe('Текст поста')
    expect(c.caption.value).toBe('Заголовок')
    expect(c.tags.value).toEqual(['a', 'b'])
    expect(mocks.setFromUrls).toHaveBeenCalledWith(['https://img/old.jpg'])
    expect(c.visibility.value).toBe('1')
    expect(c.language.value).toBe('en')
    expect(c.uploadedVideoUrl.value).toBe('peertube://host/uuid')
    expect(c.hasUploadedVideo.value).toBe(false)
    expect(c.publishLabel.value).toBe('postComposer.save')
  })

  it('репост: пустой текст, ссылка на оригинал, кнопка «Репостнуть»', () => {
    const source = { txid: 'tx-orig', message: 'оригинал' }
    const c = compose({ mode: 'repost', source })
    expect(c.message.value).toBe('')
    expect(c.repostSource).toBe(source)
    expect(c.publishLabel.value).toBe('postComposer.repostPublish')
  })
})

describe('видимость', () => {
  it('триал-аккаунт публикует только для всех, что бы ни выбрал', async () => {
    mocks.auth.getUserState = { trial: true }
    const c = compose()
    fillValidPost(c)
    c.visibility.value = '1'
    await c.publish()
    expect(mocks.sendPost.mock.calls[0]![0].settings.f).toBe('0')
    expect(c.isTrial.value).toBe(true)
  })

  it('«Платным подписчикам» доступно только при назначенной цене подписки', async () => {
    mocks.fetchAccountSettings.mockResolvedValue({ paidsubscription: 5 })
    const c = compose()
    await flush()
    expect(mocks.fetchAccountSettings).toHaveBeenCalledWith(ME)
    expect(c.paidVisibilityAvailable.value).toBe(true)

    // Отключена (-1) или не назначена — пункта нет.
    for (const paidsubscription of [-1, 0]) {
      setActivePinia(createPinia())
      mocks.fetchAccountSettings.mockResolvedValue({ paidsubscription })
      const free = compose()
      await flush()
      expect(free.paidVisibilityAvailable.value).toBe(false)
    }

    setActivePinia(createPinia())
    mocks.fetchAccountSettings.mockRejectedValue(new Error('offline'))
    const offline = compose()
    await flush()
    expect(offline.paidVisibilityAvailable.value).toBe(false)
  })
})

describe('опрос', () => {
  it('новый опрос уходит в настройки поста s.poll', async () => {
    const c = compose()
    fillValidPost(c)
    c.togglePoll(true)
    c.setPollTitle('Чай или кофе?')
    c.setPollOption(0, 'Чай')
    c.setPollOption(1, 'Кофе')
    await c.publish()
    expect(mocks.sendPost.mock.calls[0]![0].settings.poll).toEqual({
      title: 'Чай или кофе?',
      list: ['Чай', 'Кофе'],
    })
  })

  it('при правке опрос опубликованного поста переносится как был', async () => {
    const c = compose({
      mode: 'edit',
      source: {
        txid: 'tx-old',
        message: TEXT,
        tags: ['море'],
        settings: { f: '0', poll: { title: 'Куда едем?', list: ['Море', 'Горы'] } },
      },
    })
    await c.publish()
    expect(mocks.sendPost.mock.calls[0]![0].settings.poll).toEqual({
      title: 'Куда едем?',
      list: ['Море', 'Горы'],
    })
  })
})

it('статья: тело — блоки Editor.js, настройки v=a и version=2', async () => {
  const c = compose()
  c.articleMode.value = true
  c.articleCover.value = 'data:image/jpeg;base64,AAA'
  c.onCaptionInput('Как мы съездили на море')
  c.onArticleChange({ blocks: [{ type: 'paragraph', data: { text: 'Первый день' } }] })
  c.addTag('море')
  await c.publish()
  const sent = mocks.sendPost.mock.calls[0]![0]
  expect(sent.caption).toBe('Как мы съездили на море')
  expect(sent.settings).toMatchObject({ f: '0', v: 'a', version: 2 })
  expect(mocks.uploadImages).toHaveBeenCalledWith(['data:image/jpeg;base64,AAA'])
  expect(sent.images).toEqual(['https://img/0.jpg'])
  expect(sent.articleContent.blocks).toHaveLength(1)
  expect(sent.message).toBeUndefined()
})

it.each([true, false])(
  'при редактировании сохраняет обложку старой статьи, если ее не удалили (удаление %s)',
  async (remove) => {
    const url = 'https://img.example.org/book.jpg'
    const c = compose({
      mode: 'edit',
      source: {
        txid: 'old',
        caption: 'Книга',
        type: 'article',
        tags: ['книга'],
        images: [url],
        content: JSON.stringify({ blocks: [{ type: 'paragraph', data: { text: 'Однажды' } }] }),
      },
    })
    expect(c.articleCover.value).toBe(url)
    c.onCaptionInput('Новая книга')
    if (remove) c.articleCover.value = ''
    else mocks.uploadImages.mockResolvedValueOnce([url])
    await c.publish()
    expect(mocks.sendPost.mock.calls[0]![0].images).toEqual(remove ? [] : [url])
  }
)
