import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  versions: vi.fn(),
  rpc: vi.fn(),
  journal: vi.fn(),
  stalls: vi.fn(),
}))
vi.mock('@/helpers/api/request', () => ({ getByPRC: mocks.rpc, matrixFetch: mocks.versions }))
vi.mock('../services/matrix-service/sync-journal', () => ({
  syncJournal: { report: mocks.journal },
}))
vi.mock('@/helpers/diagnostics/main-thread-stalls', () => ({ recentStalls: mocks.stalls }))
vi.mock('@/helpers/api/reachability', () => ({ unreachableForS: () => 42 }))
import { clearRecentErrors, rememberError } from '@/helpers/diagnostics/recent-errors'
import { useTorStore } from '@/stores/tor-store'
import { useMessengerUiStore } from '../store/messenger-ui-store'
import { connectionState } from '@/helpers/api/direct-nodes/connection-state'
import { collectSupportReport, reportJson } from './support-report-data'

const secret = 'private-marker'
const ip = '192.0.2.1'
const now = new Date('2026-01-01T12:00:00.000Z')
beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  mocks.stalls.mockReturnValue([])
  mocks.journal.mockReturnValue({ state: 'PREPARED', stateForS: 75, recoveries: 0, journal: [] })
  mocks.rpc.mockResolvedValue({
    result: 'success',
    node: ip,
    data: {
      version: secret,
      chain: 'main',
      lastblock: { height: 3456789, hash: secret, time: '1791288000' },
    },
  })
  mocks.versions.mockImplementation(
    async () => new Response(JSON.stringify({ versions: [secret] }))
  )
})
afterEach(() => {
  clearRecentErrors()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
describe('support report v2', () => {
  it('keeps preview local and only reports known Matrix failure fields', async () => {
    const chat = useMessengerUiStore()
    chat.syncState = 'SYNCING'
    chat.syncError = secret
    chat.syncErrorDetail =
      'login timeout phase=send cause=tcp_timeout os=10060 route=direct request=20001ms | ' +
      secret +
      ' | ' +
      now.toISOString()
    const data = await collectSupportReport(now)
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.versions).not.toHaveBeenCalled()
    expect(data.report).toBe('bastyon-nextgen-support')
    expect(data.app.version).toBeTruthy()
    expect(data.network).toMatchObject({
      unreachableForS: '<=60',
      chatSync: 'SYNCING',
      chatFailure: {
        stage: 'login',
        reason: 'timeout',
        phase: 'send',
        cause: 'tcp_timeout',
        route: 'direct',
        requestMs: '<=30000',
      },
    })
    expect(mocks.journal).toHaveBeenCalledWith(now.getTime())
    expect(reportJson(data)).not.toMatch(
      /private-marker|10060|20001|2026-01|utcOffset|userAgent|generatedAt/
    )
  })
  it('does not emit free text from logs, settings, DOM, storage, network or Tor', async () => {
    const tor = useTorStore()
    Object.assign(tor, {
      available: true,
      enabled: true,
      status: 'failed',
      country: secret,
      bridgeKind: secret,
      customBridges: ip,
      activeTransport: secret,
      message: secret,
      errorCode: secret,
    })
    Object.assign(useMessengerUiStore(), {
      syncState: secret,
      syncErrorDetail: secret + ' cause=' + secret + ' route=' + secret,
    })
    rememberError(['[profile] TypeError ' + secret + ' ' + ip + ' words from a message'])
    mocks.stalls.mockReturnValue([{ ms: 7209, at: secret, scripts: [secret], detail: secret }])
    mocks.journal.mockReturnValue({
      state: secret,
      waiting: { kind: secret, mode: secret, forS: 37 },
      recoveries: 2,
      journal: [
        { ev: 'error', kind: secret, error: secret, byWatchdog: true, at: secret },
        { ev: 'response', kind: 'sync', status: 429, ms: 5600, kb: 899, raw: secret },
        { ev: 'processed', ms: 3512, at: secret },
      ],
    })
    const previous = connectionState.node
    connectionState.node = ip
    document.documentElement.dataset.nativeView = secret
    try {
      const data = await collectSupportReport(now, new AbortController().signal)
      expect(data.network.tor).toMatchObject({
        status: 'failed',
        transport: 'unknown',
        bridges: 'unknown',
      })
      expect(data.chatSync).toMatchObject({
        rateLimited: true,
        watchdogAborts: '<=1',
        lastResponse: { status: 429, ms: '<=15000' },
        lastProcessingMs: '<=5000',
      })
      expect(data.stalls.longestMs).toBe('<=15000')
      expect(data.errors.entries).toBe('<=1')
      const json = reportJson(data)
      for (const token of [
        ip,
        secret,
        'words from a message',
        '3456789',
        '1791288000',
        '7209',
        'scripts',
        'userAgent',
        'nativeView',
        'utcOffset',
        'pocketnet.app',
      ])
        expect(json).not.toContain(token)
    } finally {
      connectionState.node = previous
      delete document.documentElement.dataset.nativeView
    }
  })
  it('probes only public readiness on request and discards reply bodies', async () => {
    const data = await collectSupportReport(now, new AbortController().signal)
    expect(mocks.rpc.mock.calls[0]![0]).toMatchObject({
      method: 'getnodeinfo',
      options: { auth: false },
    })
    expect(mocks.versions).toHaveBeenCalledWith(
      'https://matrix.pocketnet.app/_matrix/client/versions',
      expect.objectContaining({ credentials: 'omit', redirect: 'error' })
    )
    expect(data.checks).toMatchObject({ rpc: { result: 'ok' }, matrixVersions: { result: 'ok' } })
    expect(reportJson(data)).not.toContain(secret)
  })
  it('rejects malformed replies without including raw errors', async () => {
    mocks.rpc.mockResolvedValue({
      result: 'success',
      data: { chain: 'test', lastblock: { height: 123, hash: secret } },
    })
    mocks.versions.mockRejectedValue(new Error(secret))
    const data = await collectSupportReport(now, new AbortController().signal)
    expect(data.checks).toMatchObject({
      rpc: { result: 'invalid' },
      matrixVersions: { result: 'unavailable' },
    })
    expect(reportJson(data)).not.toContain(secret)
  })
  it('bounds optional probes even if transports ignore cancellation', async () => {
    vi.useFakeTimers()
    mocks.rpc.mockReturnValue(new Promise(() => {}))
    mocks.versions.mockReturnValue(new Promise(() => {}))
    const report = collectSupportReport(now, new AbortController().signal)
    await vi.advanceTimersByTimeAsync(5001)
    expect((await report).checks).toMatchObject({
      rpc: { result: 'timeout' },
      matrixVersions: { result: 'timeout' },
    })
    expect(mocks.versions.mock.calls[0]![1].signal.aborted).toBe(true)
  })
})
