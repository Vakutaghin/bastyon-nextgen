import { marketOnlyAssets } from './scripts/barteron-assets.mjs'
import { barteronCss } from './scripts/barteron-css.mjs'
import { defineConfig } from 'vite'
import { cspSingleSource } from './vite-plugin-csp.js'
import vue from '@vitejs/plugin-vue'
import path from 'path'
import { readFileSync } from 'node:fs'
import wasm from 'vite-plugin-wasm'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import babel from 'vite-plugin-babel'
import { VitePWA } from 'vite-plugin-pwa'
import legacy from '@vitejs/plugin-legacy'
import { visualizer } from 'rollup-plugin-visualizer'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

/**
 * Самые старые движки, на которых приложение должно работать.
 * - Safari 15 — последний для macOS 10.15: в нём живёт WKWebView Intel-сборки.
 * - Chromium 89 — нижняя граница: top-level await (им грузится wasm tiny-secp256k1)
 *   esbuild не понижает. WebView2 на Windows 8.1 застыл на 109, Android System
 *   WebView на Android 7 — на 119.
 * Синтаксис понижает esbuild (`build.target`), недостающие функции (например
 * `Promise.withResolvers` в matrix-js-sdk) дописывает plugin-legacy по тому,
 * что реально встречается в бандле. Регэкспы esbuild не понижает: за ними
 * следит scripts/check-legacy-syntax.mjs после сборки.
 */
const OLDEST_ENGINES = ['chrome89', 'edge89', 'firefox89', 'safari15', 'ios15']
const OLDEST_ENGINES_BROWSERSLIST = [
  'chrome >= 89',
  'edge >= 89',
  'firefox >= 89',
  'safari >= 15',
  'ios_saf >= 15',
]

// Прокси для PeerTube API в dev — обход CORS (запрос идёт через тот же origin).
// Пропускает любой метод: авторизация (POST users/token) и загрузка картинок/видео
// (POST images/upload, multipart) идут тем же путём, что и чтение. Раньше здесь был
// фильтр `method === 'GET'`, из-за которого POST проваливался в SPA-fallback и
// возвращал 404 — наружу это выглядело как `peertube_image_token_404`.
function peertubeProxyPlugin() {
  const PREFIX = '/api/peertube/'

  // Тело от undici приходит уже распакованным, поэтому заголовки исходного сжатия
  // и длины отдавать браузеру нельзя — он не сможет декодировать ответ.
  const SKIP_RESPONSE_HEADERS = new Set([
    'content-encoding',
    'content-length',
    'transfer-encoding',
    'connection',
  ])

  const readBody = (req) =>
    new Promise((resolve, reject) => {
      const chunks = []
      req.on('data', (chunk) => chunks.push(chunk))
      req.on('end', () => resolve(Buffer.concat(chunks)))
      req.on('error', reject)
    })

  return {
    name: 'peertube-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(PREFIX)) return next()

        const rest = req.url.slice(PREFIX.length)
        const i = rest.indexOf('/')

        if (i === -1) return next()

        const host = rest.slice(0, i)
        const targetPath = rest.slice(i)
        const targetUrl = `https://${host}${targetPath}`
        const method = req.method || 'GET'
        const hasBody = method !== 'GET' && method !== 'HEAD'

        // Пробрасываем только то, что нужно инстансу. Content-Type обязателен как есть:
        // у multipart в нём лежит boundary, без него загрузка развалится.
        const headers = { Accept: req.headers.accept || 'application/json' }
        if (req.headers.authorization) headers.Authorization = req.headers.authorization
        if (hasBody && req.headers['content-type'])
          headers['Content-Type'] = req.headers['content-type']

        const body = hasBody ? readBody(req) : Promise.resolve(undefined)

        body
          .then((payload) => fetch(targetUrl, { method, headers, body: payload }))
          .then((fetchRes) => {
            res.statusCode = fetchRes.status
            fetchRes.headers.forEach((v, k) => {
              if (!SKIP_RESPONSE_HEADERS.has(k.toLowerCase())) res.setHeader(k, v)
            })
            return fetchRes.arrayBuffer()
          })
          .then((buf) => {
            res.end(Buffer.from(buf))
          })
          .catch((err) => {
            res.statusCode = 502
            res.setHeader('Content-Type', 'text/plain')
            res.end('Proxy error: ' + String(err.message))
          })
      })
    },
  }
}

// Пути к JS и CSS — от корня во всех сборках. Tauri отдаёт фронт с корня своего
// протокола (tauri://localhost/, http://tauri.localhost/), так что `/assets/…` там
// работает. Относительный `./` ломал любую загрузку страницы не с главной: F5 или
// Ctrl+R в WebView2 на Windows внутри мини-приложения искали скрипты в
// `/app/assets/…`, получали index.html вместо JS, и окно оставалось белым.
const base = '/'

let lazyMarket = new Set()

export default defineConfig(({ mode }) => ({
  base,
  css: { postcss: { plugins: [barteronCss] } },
  plugins: [
    // V26: в бандле Tauri действовала бы вторая CSP из index.html, и пересечение
    // двух политик резало iframe мини-апп и локальный IPFS-шлюз.
    cspSingleSource({ isTauri: process.env.VITE_TAURI === 'true' }),
    peertubeProxyPlugin(),
    babel({
      babelConfig: {
        presets: ['@babel/preset-typescript'],
        plugins: [
          [
            'babel-plugin-styled-components',
            {
              ssr: true, // Включаем для стабильной генерации хешей (componentId)
              displayName: true, // Включаем для отладки (data-styled-name)
              fileName: false,
              topLevelImportPaths: ['vue3-styled-components'], // Указываем путь импорта для vue3-styled-components
            },
          ],
        ],
      },
      filter: /\.(ts|tsx)$/,
    }),
    vue({
      script: {
        defineModel: true,
        propsDestructure: true,
      },
    }),
    mode !== 'tv' && {
      name: 'barteron-lazy-assets',
      apply: 'build',
      enforce: 'post',
      writeBundle(_, bundle) {
        lazyMarket = marketOnlyAssets(bundle)
      },
    },
    wasm(), // Плагин для поддержки WebAssembly (нужен для tiny-secp256k1)
    // Полифилы под OLDEST_ENGINES — отдельным скриптом перед входным модулем.
    // Legacy-сборка (SystemJS, nomodule) не нужна: все наши движки знают модули.
    legacy({
      modernTargets: OLDEST_ENGINES_BROWSERSLIST,
      modernPolyfills: true,
      renderLegacyChunks: false,
    }),
    // PWA: service worker для offline / установки. Отключаем в Tauri (там
    // фронт грузится через asset-протокол, SW не нужен).
    //
    // В Capacitor (VITE_CAPACITOR) он вреден: файлы и так лежат в APK, а
    // воркер после обновления отдавал код прошлой версии, и первый запуск
    // бывал белым экраном. Там собирается самоуничтожающийся sw.js без
    // регистрации: воркер старой версии подхватит его при проверке обновления,
    // удалит себя вместе с кэшем и перезагрузит страницу уже с новым кодом.
    ...(mode === 'tv' || process.env.VITE_TAURI === 'true'
      ? []
      : [
          VitePWA({
            registerType: 'autoUpdate',
            ...(process.env.VITE_CAPACITOR === 'true'
              ? { selfDestroying: true, injectRegister: false }
              : {}),
            // Manifest уже в public/manifest.webmanifest — берём его как есть.
            manifest: false,
            // В кэш — всё, без чего сайт не запустится без сети. Раньше в нём не
            // было pocketnet-bitcoin-*.js (0,6 МБ, его грузит сам index.html) и
            // WASM secp256k1 (1,2 МБ, ключи в @/blockchain) — без сети сайт не
            // стартовал. Не кэшируем только WASM шифрования чатов: 5,6 МБ, он
            // грузится, когда открывают мессенджер. Звуки и картинки справки — в кэш.
            workbox: {
              globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,wasm,mp3,jpg,webp,gif,mjs}'],
              globIgnores: ['**/matrix_sdk_crypto_wasm*.wasm'],
              maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
              // Workbox only warns when a broken glob silently empties the offline cache.
              manifestTransforms: [
                async (manifest) => {
                  const urls = manifest.map((entry) => entry.url)
                  if (
                    !urls.includes('index.html') ||
                    !urls.some((url) => url.startsWith('assets/secp256k1-')) ||
                    urls.some((url) => url.includes('matrix_sdk_crypto_wasm'))
                  )
                    throw new Error('Incomplete or unexpected Bastyon PWA precache')
                  return {
                    manifest: manifest.filter((entry) => !lazyMarket.has(entry.url)),
                    warnings: [],
                  }
                },
              ],
              navigateFallback: '/index.html',
              // /_matrix/* и /api/* — не SPA, оставляем сети. `/app/:appId` —
              // обычный маршрут приложения, из denylist убран (N29).
              navigateFallbackDenylist: [/^\/_matrix\//, /^\/api\//],
              // Кусков HLS здесь нет: PeerTube отдаёт их по Range из одного
              // большого файла, ответ — 206, а 206 в Cache API не кладётся.
              // Прежнее правило для них не сохранило ни одного куска
              // (проверено на прод-сборке 30.09.2026) и только гнало каждый
              // запрос через воркер.
              runtimeCaching: [
                {
                  urlPattern: ({ sameOrigin, url, request }) =>
                    sameOrigin &&
                    url.pathname.startsWith('/assets/') &&
                    ['script', 'style', 'font'].includes(request.destination),
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'bastyon-lazy-assets',
                    expiration: { maxEntries: 400, maxAgeSeconds: 30 * 24 * 60 * 60 },
                  },
                },
                {
                  urlPattern: ({ request }) => request.destination === 'image',
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'bastyon-images',
                    expiration: { maxEntries: 200, maxAgeSeconds: 7 * 24 * 60 * 60 },
                  },
                },
              ],
            },
            devOptions: { enabled: false },
          }),
        ]),
    // Плагин для полифиллов Node.js модулей (нужен для btc17.js)
    nodePolyfills({
      // Включаем только необходимые полифиллы
      globals: {
        Buffer: true,
        process: true,
        global: true,
      },
      // Полифиллы для конкретных модулей
      protocolImports: true,
      // Включаем require для загрузки CommonJS модулей (btc17.js)
      include: ['module', 'buffer', 'process'],
    }),
    // Визуализатор бандла: включается через BUNDLE_ANALYZE=1 pnpm build.
    // Открывает stats.html после билда (treemap), помогает находить раздутые чанки.
    ...(process.env.BUNDLE_ANALYZE === '1'
      ? [visualizer({ filename: 'dist/stats.html', open: true, gzipSize: true, brotliSize: true })]
      : []),
  ],

  resolve: {
    // Shared sources also need to resolve the shims injected by this app's Vite plugin.
    dedupe: [
      'vue',
      'pinia',
      'vue-router',
      'vue-i18n',
      '@tanstack/vue-query',
      'vite-plugin-node-polyfills',
    ],
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@mobile': path.resolve(__dirname, './src-mobile'),
      'vite-plugin-node-polyfills/shims/buffer': path.resolve(
        __dirname,
        'node_modules/vite-plugin-node-polyfills/shims/buffer'
      ),
      // Перенаправляем vue3-styled-components на наш wrapper для поддержки .withConfig
      'vue3-styled-components': path.resolve(__dirname, 'src/styled-wrapper.js'),
      // Полифиллы util/stream отключены: при включении ломалась авторизация по мнемонике.
      // Предупреждения "Module util/stream externalized for browser compatibility" в консоли можно игнорировать.
      // 'util': path.resolve(__dirname, 'node_modules/util'),
      // 'stream': path.resolve(__dirname, 'node_modules/stream-browserify'),
    },
    // Поддержка CommonJS модулей (для btc17.js)
    extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
  },

  define: {
    global: 'globalThis',
    'process.env': {},
    'process.browser': true,
    'process.version': '"v16.0.0"',
    __APP_VERSION__: JSON.stringify(pkg.version),
  },

  optimizeDeps: {
    entries: ['index.html', 'src/designs/orbit/*.html'],
    esbuildOptions: {
      define: {
        global: 'globalThis',
        'process.env': '{}',
      },
    },
    // Исключаем btc17.js из оптимизации, так как это большой CommonJS модуль
    // Vite обработает его напрямую
    // exclude: ['src/blockchain/lib/pocketnet/btc17.js'],
  },

  build: {
    target: OLDEST_ENGINES,
    cssTarget: OLDEST_ENGINES,
    minify: 'esbuild',
    // 500 KB — порог, выше которого rollup ругается. Понижено с 1000, чтобы регрессы ловились на CI.
    // Известные чанки выше порога: pocketnet-bitcoin (~900 KB) — это вендоренный btc17.js, выше не оптимизируется.
    chunkSizeWarningLimit: 500,
    copyPublicDir: mode !== 'tv',
    rollupOptions: {
      ...(mode === 'tv' ? { input: 'tv.html' } : {}),
      output: {
        manualChunks:
          mode === 'tv'
            ? undefined
            : {
                'pocketnet-bitcoin': ['src/blockchain/lib/pocketnet/btc17.js'],
                // Тяжёлые runtime-либы — отдельные чанки, не попадают в mainBundle.
                'matrix-sdk': ['matrix-js-sdk'],
                'video-hls': ['hls.js'],
                pixi: ['pixi.js'],
              },
      },
    },
  },

  server: {
    port: process.env.VITE_PORT
      ? parseInt(process.env.VITE_PORT)
      : process.env.TAURI_DEV
        ? 1990
        : 1980,
    hmr: {
      port: process.env.VITE_PORT
        ? parseInt(process.env.VITE_PORT)
        : process.env.TAURI_DEV
          ? 1990
          : 1980,
    },
    headers: {
      // Используем credentialless вместо require-corp для разрешения загрузки внешних изображений
      // require-corp блокирует все ресурсы без Cross-Origin-Resource-Policy заголовка
      'Cross-Origin-Embedder-Policy': 'credentialless',
      'Cross-Origin-Opener-Policy': 'same-origin',
    },
    proxy: {
      // MATRIX_PROXY_TARGET — свой homeserver для проверок чата
      // (e2e/matrix-receipts.live.spec.ts, локальный Synapse).
      '/_matrix': {
        target: process.env.MATRIX_PROXY_TARGET || 'https://matrix.pocketnet.app',
        changeOrigin: true,
        secure: false,
      },
    },
  },
}))
