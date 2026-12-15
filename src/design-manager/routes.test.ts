import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { pages as classic } from '@/designs/classic/pages'
import { pages as orbit } from '@/designs/orbit/pages'
import { clientRoutes, redirectMediaFeed } from '@/router/routes'
import type { PageId } from './contract'

const paths: Record<PageId, string> = {
  home: '/',
  settings: '/settings',
  limits: '/limits',
  monetization: '/monetization',
  wallets: '/wallets',
  'my-videos': '/my-videos',
  'paid-subscriptions': '/paid-subscriptions',
  'my-files': '/my-files',
  mesh: '/mesh?net=reticulum',
  explorer: '/explorer',
  'explorer-block': '/explorer/block/42',
  'explorer-tx': '/explorer/tx/abc',
  'explorer-address': '/explorer/address/example',
  'explorer-network': '/explorer/network',
  'explorer-stats': '/explorer/stats',
  'explorer-wallets': '/explorer/wallets',
  search: '/search?q=example',
  'top-accounts': '/top',
  miniapps: '/miniapps',
  'mini-app': '/app/example/board/7',
  video: '/video/subscriptions',
  audio: '/audio/playlists',
  collection: '/collection/abc',
  'my-collections': '/collections',
  library: '/library/mix',
  post: '/post/abc?commentid=root',
  compose: '/compose',
  help: '/help/settings#layout',
  'embed-post': '/embed/post/abc',
  profile: '/SkyLab',
}

for (const [design, pages] of Object.entries({ classic, orbit })) {
  describe(design, () => {
    const router = createRouter({ history: createMemoryHistory(), routes: clientRoutes(pages) })
    it('все страницы зарегистрированы один раз без dev-ui', () => {
      expect(
        router
          .getRoutes()
          .filter((r) => r.name)
          .map((r) => r.name)
          .sort()
      ).toEqual(Object.keys(paths).sort())
    })
    it.each(Object.entries(paths))('%s - %s', (name, path) => {
      const route = router.resolve(path)
      expect(route.name).toBe(name)
      expect(route.fullPath).toBe(path)
      expect(route.matched[0]?.components?.default).toBe(pages[name as PageId])
      expect(route.meta.titleKey).toMatch(/^routes\./)
      if (name === 'embed-post') expect(route.meta.embed).toBe(true)
      else {
        expect(route.meta.embed).toBeFalsy()
        expect(route.meta.helpTopic).toBeTruthy()
      }
    })
    it('вложенный путь сервиса и якорь статьи сохраняются', () => {
      expect(router.resolve(paths['mini-app']).params).toEqual({
        appId: 'example',
        innerPath: 'board/7',
      })
      expect(router.resolve(paths.help)).toMatchObject({
        params: { topic: 'settings' },
        hash: '#layout',
      })
    })
  })
}

const id = 'A'.repeat(64)
it.each([
  ['/video/saved', '/video/favorites'],
  ['/audio/music', '/audio/favorites'],
  ['/library/music', '/audio/favorites'],
  ['/library/saved-video', '/video/favorites'],
  ['/library/watch-later', '/video/later'],
  ['/library/favorites', '/?feedMode=favorites'],
  ['/?feedMode=video&q=abc#item', '/video?q=abc#item'],
  ['/?feedMode=audio', '/audio'],
  ['/explorer/peers', '/explorer/network'],
  ['/collection?c=' + id, '/collection/' + id.toLowerCase()],
  ['/collection?c=bad', '/'],
  ['/info/help', '/help/getting-started'],
  ['/info/about', '/help/about'],
  ['/info/faq', '/help/faq'],
  ['/info/howtobuy', '/help/how-to-buy-pkoin'],
])('совместимость %s -> %s', async (from, to) => {
  const routes = clientRoutes(orbit)
  // Проверяем навигацию с уже открытой ленты без запуска служб страниц.
  for (const route of routes) if (route.name) route.component = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes })
  router.beforeEach(redirectMediaFeed)
  await router.push('/')
  await router.push(from)
  expect(router.currentRoute.value.fullPath).toBe(to)
})
