// Что уходит в поддержку: версия, система, экран, язык, настройки, сеть и
// последние ошибки — и ничего из аккаунта. На компьютере система берётся у
// приложения (вебвью врёт про Windows 11 и macOS).

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  desktop: false,
  versions: vi.fn(),
  invoke: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock('@/helpers/api/request-tor', () => ({ isTauriEnv: () => mocks.desktop }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }))
vi.mock('@/helpers/api/node-selector', () => ({
  currentProxy: () => ({ host: '1.pocketnet.app', port: 8899 }),
}))
vi.mock('@/helpers/api/request', () => ({ getByPRC: mocks.rpc, matrixFetch: mocks.versions }))
vi.mock('../services/matrix-service', () => ({
  matrixService: { getBaseUrl: () => 'https://matrix.pocketnet.app' },
}))
const journal = vi.hoisted(() => ({ report: vi.fn() }))
vi.mock('../services/matrix-service/sync-journal', () => ({ syncJournal: journal }))
const reach = vi.hoisted(() => ({ unreachableForS: vi.fn() }))
vi.mock('@/helpers/api/reachability', () => reach)

import { clearRecentErrors, rememberError } from '@/helpers/diagnostics/recent-errors'
import { useTorStore } from '@/stores/tor-store'
import { useMessengerUiStore } from '../store/messenger-ui-store'
import { collectSupportReport, reportJson } from './support-report-data'

const ADDRESS = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'

beforeEach(() => {
  setActivePinia(createPinia())
  clearRecentErrors()
  mocks.versions.mockImplementation(
    async () => new Response(JSON.stringify({ versions: ['v1.1'] }))
  )
  mocks.desktop = false
  mocks.invoke.mockReset()
  mocks.rpc.mockReset()
  mocks.rpc.mockRejectedValue(new Error('offline'))
  journal.report.mockReturnValue({ state: 'PREPARED', stateForS: 75, recoveries: 0, journal: [] })
  reach.unreachableForS.mockReset().mockReturnValue(undefined)
})

afterEach(() => clearRecentErrors())

describe('collectSupportReport', () => {
  it('прикладывает к отчету код причины сбоя входа из баннера', async () => {
    const detail =
      'login timeout phase=send cause=tcp_timeout os=10060 route=direct request=20001ms | Bastyon 0.50.0 windows | 2026-01-01T12:00:00.000Z'
    useMessengerUiStore().syncErrorDetail = detail
    const report = await collectSupportReport()
    expect(report.network.chatSyncErrorDetail).toBe(detail)
    expect(report.network.services).toMatchObject({ rpc: 'unavailable', matrixVersions: 'ok' })
    expect(mocks.versions).toHaveBeenCalledWith(
      'https://matrix.pocketnet.app/_matrix/client/versions',
      expect.objectContaining({ credentials: 'omit', redirect: 'error' })
    )
  })

  it('оставляет статус Tor без URL, мостов, файлов и сырых ошибок', async () => {
    const tor = useTorStore()
    tor.available = tor.enabled = true
    tor.status = 'failed'
    tor.message = 'private-marker'
    tor.activeTransport = 'private-marker'
    tor.customBridges = 'obfs4 192.0.2.1:8443 private-marker'
    rememberError([
      '[tor] /tmp/private-marker/torrc https://service.test/private-marker?token=private-marker',
    ])
    rememberError([tor.customBridges])
    const data = await collectSupportReport()
    expect(data.settings.tor).toContain('failed')
    expect(reportJson(data)).not.toContain('private-marker')
  })

  it('версия, платформа, сеть и ошибки — без адресов', async () => {
    rememberError([`[profile] ${ADDRESS} not found`])
    useMessengerUiStore().syncState = 'SYNCING'
    mocks.rpc.mockResolvedValue({
      result: 'success',
      node: '65.21.56.203:38081',
      // Время блока бывает строкой — так отвечают некоторые ноды.
      data: {
        version: '0.22.16',
        lastblock: { height: 3_456_789, time: String(1_791_288_000 - 180) },
      },
    })
    const report = await collectSupportReport(new Date(1_791_288_000_000))

    expect(report.report).toBe('bastyon-nextgen-support')
    expect(report.generatedAt).toBe(new Date(1_791_288_000_000).toISOString())
    expect(report.utcOffset).toMatch(/^[+-]\d\d:\d\d$/)
    expect(report.app.platform).toBe('web')
    expect(report.app.version).toBeTruthy()
    expect(report.network).toMatchObject({
      node: '1.pocketnet.app:8899',
      nodeServer: '65.21.56.203:38081',
      nodeVersion: '0.22.16',
      blockHeight: 3_456_789,
      blockAgeMin: 3,
      chatServer: 'matrix.pocketnet.app',
      chatSync: 'SYNCING',
    })
    // Связь есть — поля нет вовсе.
    expect('unreachableForS' in report.network && report.network.unreachableForS).toBeFalsy()
    expect(mocks.rpc.mock.calls[0]![0]).toMatchObject({ method: 'getnodeinfo' })
    expect(report.errors.map((e) => e.message)).toEqual(['[profile] <address> not found'])
    expect(Array.isArray(report.stalls)).toBe(true)
    // Журнал синка — на момент сбора сведений.
    expect(journal.report).toHaveBeenCalledWith(1_791_288_000_000)
    expect(report.chatSync).toEqual({
      state: 'PREPARED',
      stateForS: 75,
      recoveries: 0,
      journal: [],
    })
    expect(reportJson(report)).not.toContain(ADDRESS)
  })

  it('сеть есть, а прокси молчат — сколько секунд, на момент сбора', async () => {
    reach.unreachableForS.mockReturnValue(42)
    const report = await collectSupportReport(new Date(1_791_288_000_000))
    expect(reach.unreachableForS).toHaveBeenCalledWith(1_791_288_000_000)
    expect(report.network.unreachableForS).toBe(42)
  })

  it('на компьютере система — от приложения', async () => {
    mocks.desktop = true
    mocks.invoke.mockResolvedValue({
      os: 'windows',
      name: 'Windows 11',
      version: '10.0.22631',
      arch: 'x86_64',
    })
    const report = await collectSupportReport()
    expect(mocks.invoke).toHaveBeenCalledWith('system_info')
    expect(report.app.platform).toBe('desktop')
    expect(report.system).toMatchObject({
      name: 'Windows 11',
      version: '10.0.22631',
      arch: 'x86_64',
    })
  })

  it('старая сборка без команды — остаётся строка браузера', async () => {
    mocks.desktop = true
    mocks.invoke.mockRejectedValue(new Error('command system_info not found'))
    const report = await collectSupportReport()
    expect(report.system.userAgent).toBe(navigator.userAgent)
    expect(report.system.name).toBeUndefined()
  })
})
