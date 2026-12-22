import { defineConfig } from 'vitest/config'
import path from 'path'
import { readFileSync } from 'node:fs'
import vue from '@vitejs/plugin-vue'

// Vite подставляет версию из package.json через define; в vitest нужен тот же
// глобал, иначе модули, читающие `__APP_VERSION__` (changelog), падают.
const appVersion = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8')
).version

// Node 25 сам заводит глобальный localStorage, а без --localstorage-file у него
// нет методов — он закрывает хранилище happy-dom, и тесты падают с
// «localStorage.clear is not a function». Флаг есть с Node 22; Node 20 (CI) его
// не знает и падает на нём.
const nodeMajor = Number(process.versions.node.split('.')[0])
const noNodeWebStorage = nodeMajor >= 22 ? ['--no-experimental-webstorage'] : []

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    vue({
      script: {
        defineModel: true,
        propsDestructure: true,
      },
    }),
  ],
  resolve: {
    dedupe: ['vue', 'pinia', 'vue-router', 'vue-i18n', '@tanstack/vue-query'],
    alias: {
      // The CJS build uses require('vue') outside Vite's deduplication.
      '@vue/test-utils': path.resolve(
        __dirname,
        'node_modules/@vue/test-utils/dist/vue-test-utils.esm-bundler.mjs'
      ),
      '@': path.resolve(__dirname, './src'),
      '@mobile': path.resolve(__dirname, './src-mobile'),
      'vue3-styled-components': path.resolve(__dirname, 'src/styled-wrapper.js'),
    },
    extensions: ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
  },
  test: {
    // @vue/test-utils does not declare Vue as a peer. Process it through
    // Vite so that its render context uses this app's Vue, even in a clean clone.
    server: { deps: { inline: [/vue-test-utils\.esm-bundler\.mjs$/] } },
    globals: true,
    environment: 'happy-dom',
    include: ['src/**/*.{test,spec}.{ts,js}'],
    // encryption.test.ts гонит pbkdf2 с реальным числом итераций — на медленных
    // CI-агентах и в vitest 3 с включённым isolate'ом это легко перебирает дефолт 5s.
    // Подняли до 15s; реальные тесты укладываются в 2-3s, остальное — запас на флаки.
    testTimeout: 15_000,
    poolOptions: { forks: { execArgv: noNodeWebStorage } },
    coverage: {
      provider: 'v8',
      reportsDirectory: 'coverage',
      include: ['src/**/*.{ts,js,vue}'],
      exclude: ['src/**/*.d.ts', 'src/**/*.{test,spec}.{ts,js}', 'src/main.ts', 'src/polyfills.ts'],
    },
  },
})
