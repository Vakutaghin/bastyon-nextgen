import { beforeEach, expect, it, vi } from 'vitest'
import { meshBackgroundService, radioPlatform } from '@/mesh/radio/platform'
import { useMeshBackground } from './use-mesh-background'

vi.mock('@/mesh/radio/platform', () => ({
  radioPlatform: vi.fn(),
  meshBackgroundService: vi.fn(),
}))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(radioPlatform).mockReturnValue('android')
})

it('keeps the last confirmed setting during a failed or overlapping write', async () => {
  const service = vi.mocked(meshBackgroundService)
  service
    .mockResolvedValueOnce(true)
    .mockRejectedValueOnce(new Error('storage'))
    .mockResolvedValue(false)
  const state = useMeshBackground()
  await Promise.resolve()
  expect(state.backgroundEnabled.value).toBe(true)
  const saving = state.updateBackground(false)
  expect(state.backgroundBusy.value).toBe(true)
  await state.updateBackground(true)
  await saving
  expect(state.backgroundError.value).toBe(true)
  expect(state.backgroundEnabled.value).toBe(true)
  await state.updateBackground(false)
  expect(state.backgroundError.value).toBe(false)
  expect(state.backgroundEnabled.value).toBe(false)
  const next = useMeshBackground()
  await Promise.resolve()
  expect(next.backgroundEnabled.value).toBe(false)
  expect(service.mock.calls).toEqual([[undefined], [false], [false], [undefined]])
})

it('hides the setting outside Android and handles a missing plugin', async () => {
  vi.mocked(radioPlatform).mockReturnValueOnce('tauri')
  expect(useMeshBackground().backgroundEnabled.value).toBeNull()
  expect(meshBackgroundService).not.toHaveBeenCalled()
  vi.mocked(meshBackgroundService).mockRejectedValueOnce(new Error('unsupported'))
  const state = useMeshBackground()
  await Promise.resolve()
  expect(state.backgroundEnabled.value).toBeNull()
  expect(state.backgroundError.value).toBe(true)
})
