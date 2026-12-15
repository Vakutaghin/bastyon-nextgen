import type { RouteRecordRaw, NavigationGuard } from 'vue-router'
import type { DesignPages, PageLoader } from '@/design-manager/contract'

// Общие публичные адреса. Витрина не подключает dev-ui и проверку сессии.
export function clientRoutes(pages: DesignPages, devUi?: PageLoader): RouteRecordRaw[] {
  return [
    {
      path: '/',
      name: 'home',
      component: pages['home'],
      meta: { titleKey: 'routes.home', helpTopic: 'feed' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: pages['settings'],
      meta: { titleKey: 'routes.settings', helpTopic: 'settings' },
    },
    {
      path: '/limits',
      name: 'limits',
      component: pages['limits'],
      meta: { titleKey: 'routes.limits', helpTopic: 'limits' },
    },
    {
      // О программе монетизации — без входа, как /monetization прежнего приложения.
      path: '/monetization',
      name: 'monetization',
      component: pages['monetization'],
      meta: { titleKey: 'routes.monetization', helpTopic: 'monetization' },
    },
    {
      path: '/wallets',
      name: 'wallets',
      component: pages['wallets'],
      meta: { titleKey: 'routes.wallets', helpTopic: 'wallet' },
    },
    {
      path: '/my-videos',
      name: 'my-videos',
      component: pages['my-videos'],
      meta: { titleKey: 'routes.my-videos', helpTopic: 'media-studio' },
    },
    {
      path: '/paid-subscriptions',
      name: 'paid-subscriptions',
      component: pages['paid-subscriptions'],
      meta: { titleKey: 'routes.paid-subscriptions', helpTopic: 'paid-subscriptions' },
    },
    {
      path: '/my-files',
      name: 'my-files',
      component: pages['my-files'],
      meta: { titleKey: 'routes.my-files', helpTopic: 'my-files' },
    },
    {
      path: '/mesh',
      name: 'mesh',
      component: pages['mesh'],
      meta: { titleKey: 'routes.mesh', helpTopic: 'mesh' },
    },
    // Block explorer routes must come BEFORE the catch-all /:userName below —
    // otherwise the profile route greedily matches `/explorer`, `/explorer/...`.
    {
      path: '/explorer',
      name: 'explorer',
      component: pages['explorer'],
      meta: { titleKey: 'routes.explorer', helpTopic: 'explorer' },
    },
    {
      path: '/explorer/block/:hashOrHeight',
      name: 'explorer-block',
      component: pages['explorer-block'],
      props: true,
      meta: { titleKey: 'routes.explorer-block', helpTopic: 'explorer' },
    },
    {
      path: '/explorer/tx/:txid',
      name: 'explorer-tx',
      component: pages['explorer-tx'],
      props: true,
      meta: { titleKey: 'routes.explorer-tx', helpTopic: 'explorer' },
    },
    {
      path: '/explorer/address/:address',
      name: 'explorer-address',
      component: pages['explorer-address'],
      props: true,
      meta: { titleKey: 'routes.explorer-address', helpTopic: 'explorer' },
    },
    {
      path: '/explorer/network',
      name: 'explorer-network',
      component: pages['explorer-network'],
      meta: { titleKey: 'routes.explorer-network', helpTopic: 'explorer' },
    },
    {
      path: '/explorer/stats',
      name: 'explorer-stats',
      component: pages['explorer-stats'],
      meta: { titleKey: 'routes.explorer-stats', helpTopic: 'explorer' },
    },
    {
      path: '/explorer/wallets',
      name: 'explorer-wallets',
      component: pages['explorer-wallets'],
      meta: { titleKey: 'routes.explorer-wallets', helpTopic: 'explorer' },
    },
    // Прежняя страница «Пиры сети» — теперь вкладка «Сеть».
    { path: '/explorer/peers', redirect: { name: 'explorer-network' } },
    // /search must be declared BEFORE the catch-all /:userName so the
    // profile route doesn't greedily match it.
    {
      path: '/search',
      name: 'search',
      component: pages['search'],
      meta: { titleKey: 'routes.search', helpTopic: 'search' },
    },
    // Топ аккаунтов по репутации и по PKOIN. ДО catch-all /:userName.
    {
      path: '/top',
      name: 'top-accounts',
      component: pages['top-accounts'],
      meta: { titleKey: 'routes.top-accounts', helpTopic: 'top-accounts' },
    },
    // Мини-приложения — список и iframe. Также объявляем ДО catch-all /:userName.
    {
      path: '/miniapps',
      name: 'miniapps',
      component: pages['miniapps'],
      meta: { titleKey: 'routes.miniapps', helpTopic: 'mini-apps' },
    },
    {
      path: '/app/:appId/:innerPath(.*)?',
      name: 'mini-app',
      component: pages['mini-app'],
      props: true,
      meta: { titleKey: 'routes.mini-app', helpTopic: 'mini-apps' },
    },
    // Разделы «Видео» и «Аудио»: вкладка — в адресе (`/video/subscriptions`).
    // ДО catch-all /:userName.
    // «Сохранённые» и «Моя музыка» стали «Избранным» (0.32): старые адреса — туда.
    { path: '/video/saved', redirect: '/video/favorites' },
    { path: '/audio/music', redirect: '/audio/favorites' },
    {
      path: '/video/:tab?',
      name: 'video',
      component: pages['video'],
      meta: { titleKey: 'routes.video', helpTopic: 'video-section' },
    },
    {
      path: '/audio/:tab?',
      name: 'audio',
      component: pages['audio'],
      meta: { titleKey: 'routes.audio', helpTopic: 'audio-section' },
    },
    // Коллекция или плейлист. Прежний клиент ссылается на `collection?c=<txid>`.
    {
      path: '/collection/:txid',
      name: 'collection',
      component: pages['collection'],
      meta: { titleKey: 'routes.collection', helpTopic: 'collections' },
    },
    {
      path: '/collection',
      redirect: (to) => {
        const c = typeof to.query.c === 'string' ? to.query.c.toLowerCase() : ''
        return /^[0-9a-f]{64}$/.test(c)
          ? { path: `/collection/${c}`, query: {} }
          : { path: '/', query: {} }
      },
    },
    // Свои коллекции, плейлисты и личные списки — все в одном месте.
    {
      path: '/collections',
      name: 'my-collections',
      component: pages['my-collections'],
      meta: { titleKey: 'routes.myCollections', helpTopic: 'collections' },
    },
    // Встроенные списки — вкладки разделов и лента «Избранное»; ссылки на них
    // остались в очереди плеера и закладках браузера.
    { path: '/library/saved-video', redirect: '/video/favorites' },
    { path: '/library/music', redirect: '/audio/favorites' },
    { path: '/library/watch-later', redirect: '/video/later' },
    { path: '/library/favorites', redirect: { path: '/', query: { feedMode: 'favorites' } } },
    // Личный плейлист или коллекция.
    {
      path: '/library/:listId',
      name: 'library',
      component: pages['library'],
      meta: { titleKey: 'routes.library', helpTopic: 'media-library' },
    },
    // Отдельный пост (deep-link, в т.ч. на комментарий: /post/:txid?commentid=&parentid=).
    // ДО catch-all /:userName.
    {
      path: '/post/:txid',
      name: 'post',
      component: pages['post'],
      props: true,
      meta: { titleKey: 'routes.post', helpTopic: 'post-card' },
    },
    // Композер поста (deep-link / мобильный full-screen). ДО catch-all /:userName.
    {
      path: '/compose',
      name: 'compose',
      component: pages['compose'],
      meta: { titleKey: 'routes.compose', helpTopic: 'post-composer' },
    },
    // Справка: статьи из help/<язык>/*.md, `/help` — главная. Вход не нужен:
    // справка нужнее всего до регистрации. ДО catch-all /:userName.
    {
      path: '/help/:topic?',
      name: 'help',
      component: pages['help'],
      meta: { titleKey: 'routes.help', helpTopic: 'using-help' },
    },
    // О Bastyon, частые вопросы, начало работы и PKOIN переехали в справку.
    { path: '/info/about', redirect: '/help/about' },
    { path: '/info/faq', redirect: '/help/faq' },
    { path: '/info/help', redirect: '/help/getting-started' },
    { path: '/info/howtobuy', redirect: '/help/how-to-buy-pkoin' },
    // Витрина общих компонентов — только в dev: в боевой сборке ветка и её
    // чанк выпадают (import.meta.env.DEV подставляется как false).
    ...(devUi
      ? [
          {
            path: '/dev/ui',
            name: 'dev-ui',
            component: devUi,
          },
        ]
      : []),
    // Встраиваемая (iframe) вьюха поста — без chrome (meta.embed). ДО catch-all /:userName.
    {
      path: '/embed/post/:txid',
      name: 'embed-post',
      component: pages['embed-post'],
      meta: { titleKey: 'routes.post', embed: true },
    },
    {
      path: '/:userName',
      name: 'profile',
      component: pages['profile'],
      meta: { titleKey: 'routes.profile', helpTopic: 'profile' },
    },
  ]
}

// beforeEnter не вызывается при смене query на той же странице.
export const redirectMediaFeed: NavigationGuard = (to) => {
  const mode = to.query.feedMode
  if (to.name === 'home' && (mode === 'video' || mode === 'audio'))
    return { name: mode, query: { ...to.query, feedMode: undefined }, hash: to.hash, replace: true }
}
