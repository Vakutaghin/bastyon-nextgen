import { afterEach, expect, it, vi } from 'vitest'
import { isCapacitor, isTauri, isTauriAsync } from './runtime-environment'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('a browser on the Tauri dev server still uses the web runtime', async () => {
  vi.stubEnv('VITE_TAURI', 'true')
  expect(isTauri()).toBe(false)
  expect(await isTauriAsync()).toBe(false)
  expect(isCapacitor()).toBe(false)
})

it.each(['__TAURI__', '__TAURI_INTERNALS__'])('recognizes the runtime marker %s', async (name) => {
  vi.stubGlobal(name, {})
  expect(isTauri()).toBe(true)
  expect(await isTauriAsync()).toBe(true)
  expect(isCapacitor()).toBe(false)
})

it('recognizes Capacitor independently of Tauri', () => {
  vi.stubGlobal('Capacitor', {})
  expect(isCapacitor()).toBe(true)
  expect(isTauri()).toBe(false)
})
