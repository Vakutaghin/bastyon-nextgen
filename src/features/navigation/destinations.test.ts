import { describe, expect, it } from 'vitest'
import { DEFAULT_SIDEBAR_LAYOUT } from '@/stores/header-layout'
import { isSectionPath, sidebarDestination } from './destinations'

describe('Переходы из панели разделов', () => {
  it('различает ленту, режимы, страницы и действие поддержки', () => {
    const targets = Object.fromEntries(
      DEFAULT_SIDEBAR_LAYOUT.map(({ id }) => [id, sidebarDestination(id)])
    )
    expect(targets).toEqual({
      feed: { path: '/' },
      subscriptions: { path: '/', query: { feedMode: 'subscriptions' } },
      video: { path: '/video' },
      audio: { path: '/audio' },
      articles: { path: '/', query: { feedMode: 'article' } },
      favorites: { path: '/', query: { feedMode: 'favorites' } },
      collections: { path: '/collections' },
      discussed: { path: '/', query: { feedMode: 'discussed' } },
      miniApps: { path: '/miniapps' },
      topAccounts: { path: '/top' },
      explorer: { path: '/explorer' },
      help: { path: '/help' },
      reportBug: null,
    })
  })

  it('проверяет границу вложенного раздела', () => {
    expect(isSectionPath('/video/playlists', '/video')).toBe(true)
    expect(isSectionPath('/videos', '/video')).toBe(false)
    expect(isSectionPath('/settings', '/')).toBe(false)
  })
})
