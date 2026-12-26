import { it, expect, vi } from 'vitest'
import { ref, effectScope } from 'vue'
import { nomadLibrary, preference } from './nomad-library'
import { inlineImage } from './nomad-embeds'
vi.mock('@/mesh/reticulum/rns-api', () => ({ nomadRequest: vi.fn() }))
it('stores addresses without form data and isolates offline pages and identity consent by account and node', () => {
  const scope = effectScope()
  const account = ref('A')
  const lib = scope.run(() => nomadLibrary(() => account.value))!
  const a = { node: 'aa'.repeat(16), path: '/page/a.mu', data: { field_name: 'secret' } }
  const b = { ...a, node: 'bb'.repeat(16) }
  vi.useFakeTimers()
  try {
    lib.remember(a, '#!c=2\nhello')
    lib.bookmark(a)
    expect(localStorage.getItem('BST_RNS_NOMAD_A')).not.toContain('secret')
    expect(lib.cached(a)).toContain('hello')
    account.value = 'B'
    expect(lib.cached(a)).toBeUndefined()
    expect(lib.library.value.bookmarks).toHaveLength(0)
    account.value = 'A'
    expect(lib.cached(a)).toContain('hello')
    vi.advanceTimersByTime(2001)
    expect(lib.cached(a)).toBeUndefined()
    lib.setSite(a.node, { ...preference(), identify: true })
    lib.remember(a, 'private')
    expect(lib.cached(a)).toBeUndefined()
    lib.remember(b, 'public')
    expect(lib.cached(b)).toBe('public')
    lib.remember(b, '#!c=0\nnow')
    expect(lib.cached(b)).toBeUndefined()
    lib.remember(b, '`<24|post`>')
    expect(lib.cached(b)).toBeUndefined()
    lib.setSite(a.node, { ...preference(), identify: true, trust: 'ignored' })
    expect(lib.library.value.sites[a.node]?.identify).toBe(false)
    lib.clear()
    expect(lib.library.value.recent).toHaveLength(0)
    expect(lib.library.value.bookmarks).toHaveLength(1)
  } finally {
    scope.stop()
    localStorage.removeItem('BST_RNS_NOMAD_A')
    vi.useRealTimers()
  }
})
it('rejects oversized images and foreign markup before decoding', () => {
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCv0AAAAASUVORK5CYII='
  expect(inlineImage(png)).toContain('data:image/png')
  expect(inlineImage(btoa(atob(png).slice(0, 16) + 'xxxx' + atob(png).slice(20)))).toBeUndefined()
  expect(inlineImage(btoa('<svg>' + 'a'.repeat(40) + '</svg>'))).toBeUndefined()
})
