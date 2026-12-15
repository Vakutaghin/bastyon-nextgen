// Выбор эмодзи по разделам: недавние первыми, один раздел за раз, на Windows
// без флагов; набор — без повторов и без оттенков кожи.

import { mount } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18n, setI18nLocale } from '@/i18n'
import { EMOJI_CATEGORIES } from '@/helpers/common/emoji-list'
import EmojiPanel from './emoji-panel.vue'
import { RECENT_LIMIT, readRecentEmojis, rememberEmoji } from '@/helpers/common/recent-emojis'

const render = () => mount(EmojiPanel, { global: { plugins: [i18n] } })
const tabIds = (w: ReturnType<typeof render>) =>
  w.findAll('[role="tab"]').map((tab) => tab.attributes('data-category'))
const cells = (w: ReturnType<typeof render>) =>
  w.findAll('[data-testid="emoji-grid"] button').map((b) => b.text())

beforeAll(() => setI18nLocale('ru'))
beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('набор эмодзи', () => {
  it('разделы как на клавиатуре; эмодзи без повторов и оттенков кожи', () => {
    expect(EMOJI_CATEGORIES.map((c) => c.id)).toEqual([
      'smileys',
      'people',
      'animals',
      'food',
      'travel',
      'activities',
      'objects',
      'symbols',
      'flags',
    ])
    const all = EMOJI_CATEGORIES.flatMap((c) => c.emojis)
    expect(new Set(all).size).toBe(all.length)
    expect(all.length).toBeGreaterThan(1500)
    expect(all.some((e) => /[\u{1F3FB}-\u{1F3FF}]/u.test(e))).toBe(false)
    expect(all.every((e) => e.length > 0 && !/\s/.test(e))).toBe(true)
    // Было не найти: люди, спорт, предметы, фрукты, флаги.
    for (const e of ['👩', '⚽', '🎁', '💡', '🍎', '🇷🇺', '❤️']) expect(all).toContain(e)
  })
})

describe('выбор эмодзи', () => {
  it('без недавних открывается на смайлах; раздел — по нажатию', async () => {
    const w = render()
    expect(tabIds(w)[0]).toBe('smileys')
    expect(w.get('[aria-selected="true"]').attributes('data-category')).toBe('smileys')
    expect(cells(w)[0]).toBe('😀')

    await w.get('[data-category="food"]').trigger('click')
    expect(cells(w)).toContain('🍎')
    expect(cells(w)).not.toContain('😀')
  })

  it('выбранное уходит наверх и запоминается; в следующий раз — «Недавние» первыми', async () => {
    let w = render()
    await w.findAll('[data-testid="emoji-grid"] button')[3]!.trigger('click')
    expect(w.emitted('select')).toEqual([['😁']])
    // Открытый ряд не перестраивается под курсором.
    expect(tabIds(w)).not.toContain('recent')
    w.unmount()

    w = render()
    expect(tabIds(w)[0]).toBe('recent')
    expect(cells(w)).toEqual(['😁'])
  })

  it('недавних — не больше предела, повтор не дублируется', () => {
    for (let i = 0; i < RECENT_LIMIT + 5; i++) rememberEmoji(EMOJI_CATEGORIES[0]!.emojis[i]!)
    rememberEmoji(EMOJI_CATEGORIES[0]!.emojis[RECENT_LIMIT]!)
    const list = readRecentEmojis()
    expect(list).toHaveLength(RECENT_LIMIT)
    expect(list[0]).toBe(EMOJI_CATEGORIES[0]!.emojis[RECENT_LIMIT])
    expect(new Set(list).size).toBe(list.length)
  })

  it('испорченная запись недавних — раздела нет, ничего не падает', () => {
    localStorage.setItem('bastyon_recent_emojis', '{oops')
    expect(tabIds(render())).not.toContain('recent')
  })

  it('на Windows флагов нет: её шрифт рисует вместо них буквы', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get')
    ua.mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')
    expect(tabIds(render())).not.toContain('flags')
    ua.mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')
    expect(tabIds(render())).toContain('flags')
  })
})
