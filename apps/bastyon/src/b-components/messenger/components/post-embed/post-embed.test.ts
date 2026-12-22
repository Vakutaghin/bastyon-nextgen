// Пост, присланный в чат: у статьи в превью — её текст, а не JSON блоков
// Editor.js; под карточкой — «Скопировать ссылку».

import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { i18n, setI18nLocale } from '@/i18n'

const TXID = 'b'.repeat(64)

const mocks = vi.hoisted(() => ({
  post: null as unknown,
  copy: vi.fn(async (_text: string) => true),
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/features/posts/use-post-by-txid', () => ({
  usePostByTxid: () => ({
    post: ref(mocks.post),
    isLoading: ref(false),
    isError: ref(false),
    isMissing: ref(false),
  }),
}))
vi.mock('@/features/posts/use-post-restriction', () => ({
  usePostRestriction: () => () => null,
}))
vi.mock('@/stores/modal-store', () => ({ useModalStore: () => ({ openPostModal: vi.fn() }) }))
vi.mock('@/helpers/common/clipboard', () => ({ copyText: mocks.copy }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: mocks.toast }))

import PostEmbed from './post-embed.vue'

const ARTICLE = JSON.stringify({
  time: 1,
  blocks: [
    { id: 'h', type: 'header', data: { text: 'Глава <b>первая</b>', level: 2 } },
    { id: 'p', type: 'paragraph', data: { text: 'Жили-были &amp; дед' } },
    {
      id: 'l',
      type: 'list',
      data: { style: 'unordered', items: [{ content: 'пункт', items: [] }] },
    },
  ],
  version: '2.28.0',
})

function post(content: string, type = 'share') {
  return {
    txid: TXID,
    title: '',
    content,
    type,
    images: [],
    timestamp: new Date().toISOString(),
    author: { name: 'Алиса', address: 'PAlice', avatar: null, letter: 'А' },
    settings: undefined,
  }
}

const render = () =>
  mount(PostEmbed, {
    props: { target: { txid: TXID, isVideo: false } },
    global: { plugins: [i18n] },
  })

beforeAll(() => setI18nLocale('ru'))
beforeEach(() => {
  setActivePinia(createPinia())
  mocks.copy.mockClear()
  mocks.toast.success.mockClear()
})

describe('пост в чате', () => {
  it('статья — текстом её блоков, без разметки и JSON', () => {
    mocks.post = post(ARTICLE, 'article')
    const text = render().text()
    expect(text).toContain('Глава первая Жили-были & дед пункт')
    expect(text).not.toContain('"blocks"')
    expect(text).not.toContain('[object Object]')
    expect(text).not.toContain('<b>')
  })

  it('заголовок статьи в превью не повторяется', () => {
    mocks.post = { ...post(ARTICLE, 'article'), title: 'Глава первая' }
    const text = render().text()
    expect(text).toContain('Глава первая')
    expect(text).toContain('Жили-были & дед пункт')
    expect(text.match(/Глава первая/g)).toHaveLength(1)
  })

  it('обычный пост — как был, без HTML', () => {
    mocks.post = post('Привет<br>мир')
    expect(render().text()).toContain('Привет мир')
  })

  it('«Скопировать ссылку» — адрес поста, пост при этом не открывается', async () => {
    mocks.post = post('Привет')
    const w = render()
    const button = w.get('[data-testid="post-embed-copy-link"]')
    expect(button.attributes('aria-label')).toBe('Скопировать ссылку на пост')
    await button.trigger('click')
    await vi.waitFor(() => expect(mocks.copy).toHaveBeenCalled())
    expect(mocks.copy).toHaveBeenCalledWith(`https://bastyon.com/post?s=${TXID}`)
    expect(mocks.toast.success).toHaveBeenCalled()
  })
})
