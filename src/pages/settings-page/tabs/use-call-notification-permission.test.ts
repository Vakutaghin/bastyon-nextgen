import { afterEach, expect, it, vi } from 'vitest'
import { notificationWarning } from './use-call-notification-permission'
const mock = vi.hoisted(() => ({ android: false, incomingPermission: vi.fn() }))
vi.mock('@/b-components/messenger/services/audio-call/android', () => ({
  androidCalls: mock,
  hasAndroidCalls: () => mock.android,
}))
vi.mock('@/b-components/video-uploader/utils/environment', () => ({ isTauri: () => false }))
afterEach(() => {
  vi.unstubAllGlobals()
  mock.android = false
})
it('checks browser permission again after it changes without rewriting the preference', async () => {
  const state = { permission: 'granted' }
  vi.stubGlobal('Notification', state)
  expect(await notificationWarning()).toBeNull()
  state.permission = 'denied'
  expect(await notificationWarning()).toBe('browserBlocked')
  vi.stubGlobal('Notification', undefined)
  expect(await notificationWarning()).toBe('noNotifications')
})
it('detects disabled Android notifications and plugin failures', async () => {
  mock.android = true
  mock.incomingPermission
    .mockResolvedValueOnce({ enabled: false })
    .mockResolvedValueOnce({ enabled: true })
    .mockRejectedValueOnce(Error())
  expect(await notificationWarning()).toBe('androidBlocked')
  expect(await notificationWarning()).toBeNull()
  expect(await notificationWarning()).toBe('permissionUnknown')
})
