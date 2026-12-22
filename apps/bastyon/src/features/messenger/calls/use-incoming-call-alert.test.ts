import { effectScope, nextTick, reactive, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { useIncomingCallAlert } from './use-incoming-call-alert'

const native = vi.hoisted(() => ({
  enabled: false,
  setRinging: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/features/messenger/services/audio-call/android', () => ({
  hasAndroidCalls: () => native.enabled,
  androidCalls: { setRinging: native.setRinging },
}))

const settings = reactive({ browserNotif: false })
const desktop = vi.hoisted(() => ({ enabled: false, attention: vi.fn() }))
vi.mock('@/stores/notification-settings-store', () => ({
  useNotificationSettingsStore: () => settings,
}))
vi.mock('@/helpers/common/runtime-environment', () => ({
  isTauri: () => desktop.enabled,
}))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ requestUserAttention: desktop.attention }),
  UserAttentionType: { Informational: 2 },
}))

afterEach(() => {
  settings.browserNotif = false
  native.enabled = false
  desktop.enabled = false
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('shows one generic background alert and withdraws it on cancellation or focus', async () => {
  let hidden = true
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  const close = vi.fn()
  const shown = vi.fn()
  vi.stubGlobal(
    'Notification',
    class {
      static permission = 'granted'
      close = close
      constructor(title: string, options: NotificationOptions) {
        shown(title, options)
      }
    }
  )
  const scope = effectScope()
  const ringing = ref<string | null>('private-id')
  scope.run(() => useIncomingCallAlert(ringing, () => Date.now() + 30000))
  expect(shown).not.toHaveBeenCalled()
  settings.browserNotif = true
  await nextTick()
  document.dispatchEvent(new Event('visibilitychange'))
  expect(shown).toHaveBeenCalledTimes(1)
  expect(shown.mock.calls[0]?.[1]).toMatchObject({ silent: true, icon: '/img/icon-192.png' })
  expect(JSON.stringify(shown.mock.calls)).not.toContain('private-id')
  hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  expect(close).toHaveBeenCalledTimes(1)
  hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  ringing.value = null
  await nextTick()
  expect(close).toHaveBeenCalledTimes(2)
  scope.stop()
})

it('clears native attention when the incoming call ends', async () => {
  desktop.enabled = true
  settings.browserNotif = true
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  const scope = effectScope()
  scope.run(() => useIncomingCallAlert(ref('ringing'), () => Date.now() + 30000))
  await flushPromises()
  expect(desktop.attention).toHaveBeenLastCalledWith(2)
  scope.stop()
  await flushPromises()
  expect(desktop.attention).toHaveBeenLastCalledWith(null)
})

it('hands Android only the invite deadline and clears the alert on replacement or opt-out', async () => {
  native.enabled = true
  native.setRinging.mockResolvedValue(undefined)
  const scope = effectScope()
  const ringing = ref<string | null>('first')
  let deadline = Date.now() + 15000
  scope.run(() => useIncomingCallAlert(ringing, () => deadline))
  expect(native.setRinging).not.toHaveBeenCalled()
  settings.browserNotif = true
  await nextTick()
  const first = deadline
  deadline += 5000
  ringing.value = 'second'
  await nextTick()
  settings.browserNotif = false
  await nextTick()
  expect(native.setRinging.mock.calls).toEqual([
    [{ expiresAt: first }],
    [{ expiresAt: 0 }],
    [{ expiresAt: deadline }],
    [{ expiresAt: 0 }],
  ])
  scope.stop()
})
