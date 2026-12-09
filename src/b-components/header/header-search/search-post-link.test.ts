import { describe, expect, it, vi, beforeAll } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { i18n, setI18nLocale } from '@/i18n'
import { searchPostLink } from './search-post-link'
import SearchPostLinkLabel from './search-post-link-label.vue'

const state = vi.hoisted(() => ({ target: null as unknown, missing: false, error: false }))
vi.mock('@/b-components/messenger/components/post-embed/use-post-by-txid', () => ({
  usePostByTxid: () => ({
    post: ref(state.target),
    isMissing: ref(state.missing),
    isError: ref(state.error),
  }),
}))
const txid = 'a'.repeat(64)
const link = 'bastyon://post?s=' + txid

beforeAll(() => setI18nLocale('ru'))

describe('search link snippets', () => {
  it.each([link, 'https://bastyon.com/post/' + txid, 'https://bastyon.com/index?v=' + txid])(
    'recognizes %s',
    (url) => {
      expect(searchPostLink({ m: encodeURIComponent(url), c: url })?.txid).toBe(txid)
    }
  )
  it('keeps query parameters out of external previews and preserves mixed text posts', () => {
    expect(searchPostLink({ u: 'https://example.org/story?q=word' })?.source).toBe(
      'example.org/story'
    )
    expect(searchPostLink({ c: 'Story', m: link })).toBeNull()
    expect(searchPostLink({ m: link + ' and more' })).toBeNull()
  })
  it.each([
    [{ title: 'Заголовок' }, false, false, 'Заголовок'],
    [{ type: 'contentDelete' }, false, false, 'Публикация удалена'],
    [{ repostDeleted: true }, false, false, 'Публикация удалена'],
    [null, true, false, 'Предпросмотр недоступен'],
    [null, false, true, 'Предпросмотр недоступен'],
    [{ settings: { f: '3' }, title: 'Закрытый текст' }, false, false, 'aaaaaaaa...aaaaaa'],
  ] as const)('renders the linked post state %#', (target, missing, error, label) => {
    Object.assign(state, { target, missing, error })
    const wrapper = mount(SearchPostLinkLabel, {
      props: { link: searchPostLink({ m: link })! },
      global: { plugins: [i18n] },
    })
    expect(wrapper.text()).toBe('Ссылка на пост в Bastyon' + label)
  })
})
