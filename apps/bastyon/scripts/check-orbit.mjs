// Отдельная сборка витрины в памяти. Проверяем и косвенные импорты.
import { resolve, relative, sep } from 'node:path'
import { build } from 'vite'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import wasm from 'vite-plugin-wasm'
import vue from '@vitejs/plugin-vue'
import { isDesignEntry, isLegacyUi } from './design-boundaries.mjs'

const src = resolve('src')
await build({
  configFile: false,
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
      '@': src,
      '@mobile': resolve('src-mobile'),
      'vue3-styled-components': resolve(src, 'styled-wrapper.js'),
    },
  },
  plugins: [
    vue(),
    wasm(),
    nodePolyfills({ include: ['module', 'buffer', 'process'] }),
    {
      name: 'check-orbit-isolation',
      generateBundle() {
        for (const id of this.getModuleIds()) {
          const name = relative(src, id.split('?')[0]).split(sep).join('/')
          if (name.startsWith('designs/classic/') || isLegacyUi(name) || isDesignEntry(name)) {
            this.error('Orbit зависит от Classic через ' + name)
          }
        }
      },
    },
  ],
  build: {
    target: 'esnext',
    write: false,
    minify: false,
    rollupOptions: {
      input: ['preview', 'shell', 'feed'].map((name) =>
        resolve(src, 'designs/orbit/' + name + '.html')
      ),
    },
  },
})
