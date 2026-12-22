import { beforeEach, describe, expect, it, vi } from 'vitest'
import { changeTorRoute } from '@/helpers/tor/route-lifetime'
import { installUpdate } from './install-update'

const h = vi.hoisted(() => ({ invoke: vi.fn(), relaunch: vi.fn(), gate: vi.fn() }))
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: h.relaunch }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: h.invoke, Channel: class {} }))
vi.mock('@/helpers/tor/tor-gate', () => ({ torRoute: h.gate }))
vi.mock('@/stores/tor-store', () => ({
  useTorStore: () => ({ socksPort: 9250, session: { generation: 7 } }),
}))

describe('installUpdate', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    h.gate.mockResolvedValue('direct')
  })
  it.each(['direct', 'tor'])('сохраняет маршрут %s до проверки подписи', async (mode) => {
    h.gate.mockResolvedValue(mode)
    h.invoke.mockImplementation(async (_, { progress }) => {
      progress.onmessage({ received: 2, total: 4 })
      progress.onmessage({ received: 3, total: null })
      progress.onmessage({ install: true })
      return true
    })
    const report = vi.fn()
    expect(await installUpdate(report)).toBe('restarting')
    expect(h.invoke).toHaveBeenCalledWith('install_signed_update', {
      generation: 7,
      socksPort: mode === 'tor' ? 9250 : null,
      progress: expect.anything(),
    })
    expect(report.mock.calls.map(([p]) => p.fraction)).toEqual([null, 0.5, null, 1])
    expect(h.relaunch).toHaveBeenCalledOnce()
  })
  it('не скачивает после выключения во время ожидания', async () => {
    h.gate.mockImplementation(async () => {
      changeTorRoute()
      return 'direct'
    })
    await expect(installUpdate(vi.fn())).rejects.toMatchObject({ name: 'AbortError' })
    expect(h.invoke).not.toHaveBeenCalled()
  })
  it('не перезапускает без обновления или при ошибке подписи', async () => {
    h.invoke.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('signature'))
    expect(await installUpdate(vi.fn())).toBe('unavailable')
    await expect(installUpdate(vi.fn())).rejects.toThrow(/signature/)
    expect(h.relaunch).not.toHaveBeenCalled()
  })
})
