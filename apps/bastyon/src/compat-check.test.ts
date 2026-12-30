// Экран «Приложение не запустилось» (public/compat-check.js): на языке,
// выбранном в приложении, иначе — системы; на всех языках приложения. Обычный
// скрипт на ES5, поэтому выполняется текстом.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SUPPORTED_LOCALES } from '@/i18n'

const CODE = readFileSync(join(process.cwd(), 'public/compat-check.js'), 'utf8')

function showFor(language: string, saved: string | null, ua = 'Mozilla/5.0 (Windows NT 10.0)') {
  vi.stubGlobal('navigator', { language, userAgent: ua })
  vi.stubGlobal('localStorage', { getItem: () => saved })
  // Без модулей экран показывается сразу.
  vi.spyOn(document, 'createElement').mockImplementationOnce(() => ({}) as HTMLElement)
  new Function(CODE)()
  return document.querySelector('[role="alert"]')?.textContent ?? ''
}

beforeEach(() => {
  document.body.innerHTML = ''
  delete (window as { __bastyonBooted?: boolean }).__bastyonBooted
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('экран «Приложение не запустилось»', () => {
  it('на каждом языке приложения — свой, с подсказкой для системы', () => {
    const seen = new Set<string>()
    for (const locale of SUPPORTED_LOCALES) {
      document.body.innerHTML = ''
      const text = showFor('en-US', locale)
      expect(text, locale).toMatch(/WebView2/)
      seen.add(text)
    }
    expect(seen.size).toBe(SUPPORTED_LOCALES.length)
  })

  it('язык не выбирали — по языку системы; незнакомый — английский', () => {
    for (const [language, sample] of [
      ['de-AT', 'Die App konnte nicht starten'],
      ['ko-KR', '앱을 시작할 수 없습니다'],
      ['uk-UA', 'Приложение не запустилось'],
      ['pt-BR', 'The app could not start'],
      ['', 'The app could not start'],
    ] as const) {
      document.body.innerHTML = ''
      expect(showFor(language, null), language).toContain(sample)
    }
  })

  it('подсказка — по системе: телефоны, macOS, остальное', () => {
    for (const [ua, sample] of [
      ['iPhone; CPU iPhone OS 14_0', 'Обновление ПО'],
      ['Linux; Android 8.1', 'Android System WebView'],
      ['Macintosh; Intel Mac OS X 10_15', 'Safari 15.6'],
      ['X11; Linux x86_64', 'WebKitGTK'],
    ] as const) {
      document.body.innerHTML = ''
      expect(showFor('ru-RU', null, ua), ua).toContain(sample)
    }
  })

  it('приложение запустилось — экрана нет', () => {
    ;(window as { __bastyonBooted?: boolean }).__bastyonBooted = true
    expect(showFor('ru-RU', null)).toBe('')
  })
})

const messages = JSON.parse(readFileSync(join(process.cwd(), 'src-tauri/src/startup.json'), 'utf8'))
const download =
  'https://github.com/Vakutaghin/bastyon-nextgen/releases/latest/download/Windows-Bastyon-NextGen-Compatible-x64-setup.exe'

describe('восстановление в настольном приложении', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('__bastyonStartup', { messages, compatible: false, download })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('дает скачать Compatible во внешнем браузере на любом языке', () => {
    const invoke = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('__TAURI_INTERNALS__', { invoke })
    for (const locale of SUPPORTED_LOCALES) {
      document.body.innerHTML = ''
      const text = showFor('en', locale)
      expect(text).toContain(messages[locale].download)
      document.querySelector('button')?.click()
      expect(invoke).toHaveBeenCalledWith('plugin:opener|open_url', { url: download })
    }
    expect(invoke).toHaveBeenCalledTimes(SUPPORTED_LOCALES.length)
  })

  it('если IPC не работает, оставляет копируемую ссылку', () => {
    vi.stubGlobal('__TAURI_INTERNALS__', undefined)
    showFor('ru', null)
    document.querySelector('button')?.click()
    expect(document.body.textContent).toContain(download)
  })

  it('не предлагает Compatible из нее самой или при отсутствии сборки', () => {
    for (const compatible of [true, false]) {
      document.body.innerHTML = ''
      vi.stubGlobal('__bastyonStartup', {
        messages,
        compatible,
        download: compatible ? download : null,
      })
      const text = showFor('ru', null)
      expect(text).not.toContain('Compatible')
      expect(text).toContain('Повторить запуск')
      if (compatible) expect(text).not.toContain('WebView2')
    }
  })

  it('ждет медленное окно, не выдает задержку за ошибку движка и убирает подсказку', () => {
    const host = Object.assign(new EventTarget(), {
      __bastyonStartup: { messages, compatible: false, download },
    })
    vi.stubGlobal('localStorage', { getItem: () => 'ru' })
    vi.spyOn(document, 'createElement').mockImplementationOnce(
      () => ({ noModule: false }) as HTMLScriptElement
    )
    new Function('window', CODE)(host)
    vi.advanceTimersByTime(44999)
    expect(document.getElementById('bastyon-startup-recovery')).toBeNull()
    vi.advanceTimersByTime(1)
    expect(document.body.textContent).toContain(messages.ru.slow)
    expect(document.body.textContent).not.toContain('Приложение не запустилось')
    host.dispatchEvent(new Event('bastyon-mounted'))
    expect(document.getElementById('bastyon-startup-recovery')).toBeNull()
  })

  it('убирает предупреждение после успешного монтирования Vue', () => {
    showFor('ru', null)
    expect(document.querySelector('[role="alert"]')).not.toBeNull()
    window.dispatchEvent(new Event('bastyon-mounted'))
    vi.advanceTimersByTime(50000)
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })
})
