import { join, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { URL } from 'node:url'
import wasm from 'vite-plugin-wasm'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import basicSsl from '@vitejs/plugin-basic-ssl'
import vue from '@vitejs/plugin-vue'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { HOST_ORIGINS } from './build/host-origins'
import { indexPhp } from './build/index-php'
import { devManifest, standIdentity, standManifest } from './build/manifest'
import { noMock } from './build/no-mock'

/** Shown in the settings. */
const APP_VERSION = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version: string
  }
).version

/**
 * Oldest engines we build for — the same as bastyon-nextgen (Safari 15,
 * Chromium 89). Barteron NextGen runs inside the host's WebView, so it cannot need
 * a newer engine than the host itself.
 */
const OLDEST_ENGINES = ['chrome89', 'edge89', 'firefox89', 'safari15', 'ios15']

const isNative = (mode: string) => mode === 'tauri' || mode === 'capacitor'

const assets = dirname(createRequire(import.meta.url).resolve('@nextgen/barteron/icon.png'))
export default defineConfig(({ mode }) => ({
  publicDir: assets,
  plugins: [
    !isNative(mode) && {
      name: 'barteron-web-worker',
      configureServer(server) {
        server.middlewares.use('/miniapp-service-worker.js', (_req, res) => {
          res.setHeader('Content-Type', 'application/javascript')
          res.end(readFileSync('public/miniapp-service-worker.js'))
        })
      },
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'miniapp-service-worker.js',
          source: readFileSync('public/miniapp-service-worker.js'),
        })
      },
    },
    vue(),
    isNative(mode) && wasm(),
    isNative(mode) && nodePolyfills({ include: ['module', 'buffer', 'process'] }),
    !isNative(mode) &&
      devManifest({
        id: 'barterondev.pocketnet.app',
        name: 'Barteron NextGen (dev)',
        allowedOrigins: HOST_ORIGINS,
      }),
    // BARTERON_STAND=test: the copy for test.barter.pocketnet.app with its own id.
    !isNative(mode) && standManifest(standIdentity(process.env.BARTERON_STAND)),
    // `pnpm dev:https`: the CSP of bastyon-nextgen's web build (index.html) allows
    // only https frames and requests, so a sideloaded dev server must be https.
    // The old app ran its dev server on https as well.
    mode === 'https' && basicSsl({ name: 'barteron-dev', domains: ['localhost'] }),
    // barteron.club serves index.php: the page plus link-preview tags (php/og.php).
    !isNative(mode) && indexPhp(),
    isNative(mode) && {
      name: 'barteron-native-assets',
      transformIndexHtml() {
        if (mode !== 'capacitor') return []
        return [
          {
            tag: 'meta',
            injectTo: 'head-prepend' as const,
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content:
                "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https:; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' blob: https:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-src 'none'; form-action 'self'",
            },
          },
        ]
      },
      generateBundle() {
        for (const fileName of [
          'favicon.ico',
          ...readdirSync(join(assets, 'docs/ru-RU')).map((name) => 'docs/ru-RU/' + name),
        ]) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(join(assets, fileName)) })
        }
      },
    },
    // No SDK mock in a build that does not allow it (both deploys).
    noMock(isNative(mode) || loadEnv(mode, process.cwd(), 'VITE_').VITE_ALLOW_MOCK !== 'true'),
  ],
  define: {
    ...(isNative(mode) && {
      'import.meta.env.VITE_ALLOW_MOCK': '"false"',
      'import.meta.env.VITE_SHOWCASE': '"false"',
    }),
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    // vue-i18n build flags: Composition API only, no devtools in production.
    __VUE_I18N_FULL_INSTALL__: true,
    __VUE_I18N_LEGACY_API__: false,
    __INTLIFY_PROD_DEVTOOLS__: false,
  },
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
  },
  server: {
    host: mode === 'tauri' ? '127.0.0.1' : undefined,
    port: mode === 'tauri' ? 5181 : 5180,
    watch: { ignored: ['**/android/**', '**/src-tauri/**', '**/dist-native/**'] },
    strictPort: true,
    cors: { origin: [...HOST_ORIGINS] },
  },
  preview: {
    port: 5180,
    strictPort: true,
  },
  build: {
    target: OLDEST_ENGINES,
    outDir: isNative(mode)
      ? 'dist-native/' + mode
      : mode === 'test'
        ? 'dist-mock'
        : process.env.BARTERON_STAND
          ? 'dist-stand'
          : 'dist',
    copyPublicDir: !isNative(mode),
  },
  test: {
    environment: 'happy-dom',
    include: ['../../packages/barteron/src/**/*.test.ts', 'src/**/*.test.ts', 'build/**/*.test.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
    // The first test of a file waits for the app's modules to transform: on a
    // busy machine, or under --coverage, that alone takes more than 5 s.
    testTimeout: 15_000,
    // Node 25 has its own `localStorage` on by default, without a working
    // `clear()`, and it hides happy-dom's: every test fails in setup.ts. Node 20
    // does not know the flag and would not start the worker with it.
    execArgv: process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage')
      ? ['--no-experimental-webstorage']
      : [],
    setupFiles: ['../../packages/barteron/src/test/setup.ts'],
    // `pnpm test:coverage`: the report the code audit (AUDIT.md) works from.
    coverage: {
      provider: 'v8',
      allowExternal: true,
      include: ['../../packages/barteron/src/**/*.{ts,vue}', 'src/**/*.{ts,vue}', 'build/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts', 'src/test/**', 'src/i18n/locales/**', 'src/data/**'],
      reporter: ['text-summary', 'json-summary', 'json', 'html'],
    },
  },
}))
