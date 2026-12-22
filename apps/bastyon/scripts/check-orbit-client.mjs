import process from 'node:process'
import console from 'node:console'
// Проверяем полный клиент с настоящими main.ts, роутером, CSP и настройками PWA.
// Копируем только исходники и входные файлы сборки. Рабочую папку не изменяем.
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { relative, resolve, join, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import { isLegacyUi } from './design-boundaries.mjs'

const root = mkdtempSync(join(tmpdir(), 'orbit-client-'))
const target = process.argv[2] ?? 'web'
try {
  if (!['web', 'tauri', 'capacitor'].includes(target))
    throw new Error('Expected web, tauri or capacitor')
  for (const name of [
    'src',
    'src-mobile',
    'index.html',
    'package.json',
    'tsconfig.json',
    'vite.config.js',
    'vite-plugin-csp.js',
    'scripts/barteron-css.mjs',
    'scripts/barteron-assets.mjs',
    'public',
    'help',
    'changelogs',
  ]) {
    cpSync(resolve(name), join(root, name), {
      recursive: true,
      filter(file) {
        const path = relative(resolve('src'), file).split(sep).join('/')
        return path !== 'designs/classic' && !isLegacyUi(path)
      },
    })
  }
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction')
  const options = {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_TAURI: String(target === 'tauri'),
      VITE_CAPACITOR: String(target === 'capacitor'),
    },
  }
  execFileSync(
    process.execPath,
    [
      '--max-old-space-size=4096',
      resolve('node_modules/vite/bin/vite.js'),
      'build',
      '--mode',
      'orbit-only',
    ],
    options
  )
  execFileSync(process.execPath, [resolve('scripts/check-legacy-syntax.mjs')], options)
  const read = (path) => readFileSync(join(root, 'dist', path), 'utf8')
  const html = read('index.html')
  if (target === 'web') {
    const sw = read('sw.js')
    const assets = Array.from(
      html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g),
      (m) => m[1]
    )
    if (
      !assets.length ||
      !assets.every((name) => sw.includes(name)) ||
      !sw.includes('index.html') ||
      !sw.includes('secp256k1') ||
      sw.includes('matrix_sdk_crypto_wasm')
    )
      throw new Error('Incomplete Orbit precache')
  } else if (html.includes('registerSW.js'))
    throw new Error('Native build registered a service worker')
  if (target === 'tauri' && html.includes('Content-Security-Policy'))
    throw new Error('Duplicate CSP')
  if (target === 'capacitor' && !read('sw.js').includes('unregister'))
    throw new Error('Old service worker not removed')
  console.log('Orbit without Classic OK (' + target + ')')
} finally {
  rmSync(root, { recursive: true, force: true })
}
