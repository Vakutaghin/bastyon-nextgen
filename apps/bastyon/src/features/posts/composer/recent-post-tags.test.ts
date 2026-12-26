import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RECENT_POST_TAGS_PREFIX } from '@/blockchain/constants/storage'
import { readRecentPostTags, rememberPostTags } from './recent-post-tags'

describe('недавние теги публикаций', () => {
  beforeEach(() => localStorage.clear())

  it('разделяет аккаунты и языки, повторный тег поднимает наверх', () => {
    rememberPostTags('P1', 'ru', ['море', 'горы', 'утро'])
    rememberPostTags('P1', 'ru', ['УТРО', 'Будильник', 'будильник'])
    rememberPostTags('P1', 'en', ['alarm'])
    rememberPostTags('P2', 'ru', ['таймер'])
    expect(readRecentPostTags('P1', 'ru')).toEqual(['утро', 'будильник', 'море', 'горы'])
    expect(readRecentPostTags('P1', 'en')).toEqual(['alarm'])
    expect(readRecentPostTags('P2', 'ru')).toEqual(['таймер'])
    expect(readRecentPostTags(null, 'ru')).toEqual([])
  })

  it('оставляет 30 последних разных тегов', () => {
    for (let i = 0; i <= 30; i++) rememberPostTags('P1', 'ru', ['тег' + i])
    const list = readRecentPostTags('P1', 'ru')
    expect(list).toHaveLength(30)
    expect(list[0]).toBe('тег30')
    expect(list).not.toContain('тег0')
  })

  it('переживает повреждение данных и отказ хранилища', () => {
    const key = RECENT_POST_TAGS_PREFIX + 'P1:ru'
    localStorage.setItem(key, '{')
    expect(readRecentPostTags('P1', 'ru')).toEqual([])
    localStorage.setItem(key, '[null, 1, "", "Утро"]')
    expect(readRecentPostTags('P1', 'ru')).toEqual(['утро'])
    vi.stubGlobal('localStorage', undefined)
    try {
      expect(() => rememberPostTags('P1', 'ru', ['утро'])).not.toThrow()
      expect(readRecentPostTags('P1', 'ru')).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
