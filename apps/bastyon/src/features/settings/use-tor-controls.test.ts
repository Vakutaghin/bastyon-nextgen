import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { miniAppsBridge } from '@/mini-apps/core/bridge'
import { useTorStore } from '@/stores/tor-store'
import { useTorControls } from './use-tor-controls'

vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string, args?: unknown) => key + JSON.stringify(args ?? {}),
    locale: { value: 'ru' },
  }),
}))
vi.mock('@/composables/use-connection-mode', () => ({
  CONNECTION_MODES: [],
  useConnectionMode: () => ({}),
}))
vi.mock('@/helpers/api/direct-nodes/connection-route', () => ({ directAvailable: () => false }))

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  useTorStore().available = true
})

const input = (value: string) => ({ target: { value } }) as unknown as Event

describe('черновик мостов Classic и Orbit', () => {
  it('не показывает сырые ошибки процесса и сервиса мостов', async () => {
    const tor = useTorStore()
    tor.status = 'failed'
    tor.message = 'private-marker'
    vi.spyOn(tor, 'requestBridges').mockRejectedValue(new Error('private-marker'))
    const menu = useTorControls(vi.fn(), vi.fn())
    await menu.onRequestBridges()
    expect(menu.statusLine.value).not.toContain('private-marker')
    expect(menu.requestNote.value).toContain('torRequestBridgesFailed')
    expect(menu.requestNote.value).not.toContain('private-marker')
  })
  it.each(['text', 'kind'])('поздний ответ после правки %s игнорируется', async (edit) => {
    const tor = useTorStore()
    vi.spyOn(tor, 'requestBridges').mockResolvedValue({
      country: null,
      bridges: ['203.0.113.1:443'],
    })
    const apply = vi.spyOn(tor, 'applyAndRestart')
    const menu = useTorControls(vi.fn(), vi.fn())
    menu.onSelectKind('custom')
    const task = menu.onRequestBridges()
    const blocked = menu.onApplyBridges()
    if (edit === 'text') menu.onCustomTextareaInput(input('my draft'))
    else {
      menu.onSelectKind('none')
      menu.onSelectKind('custom')
    }
    await Promise.all([task, blocked])
    expect(apply).not.toHaveBeenCalled()
    expect(menu.localCustom.value).toBe(edit === 'text' ? 'my draft' : '')
    expect(menu.requestNote.value).toBeNull()
    expect(menu.dirty.value).toBe(true)
  })
  it('отказ и частичный результат оставляют текст до правки', async () => {
    const tor = useTorStore()
    const apply = vi
      .spyOn(tor, 'applyAndRestart')
      .mockRejectedValueOnce(new Error('tor_no_bridges'))
    const menu = useTorControls(vi.fn(), vi.fn())
    menu.onSelectKind('custom')
    menu.onCustomTextareaInput(input('bad'))
    await menu.onApplyBridges()
    expect(menu.dirty.value).toBe(true)
    expect(menu.requestNote.value).toContain('torErrorNoBridges')
    apply.mockImplementationOnce(async () => {
      tor.rejectedBridges = ['bad']
      tor.customBridges = '203.0.113.1:443'
    })
    menu.onCustomTextareaInput(input('bad\n203.0.113.1:443'))
    await menu.onApplyBridges()
    expect(menu.requestNote.value).toContain('"accepted":1,"rejected":1')
    expect(menu.localCustom.value).toContain('bad')
    expect(menu.dirty.value).toBe(true)
    apply.mockImplementationOnce(async () => {
      tor.rejectedBridges = []
    })
    menu.onCustomTextareaInput(input('203.0.113.1:443'))
    await menu.onApplyBridges()
    expect(menu.dirty.value).toBe(false)
  })
})

describe('статус Tor', () => {
  it('различает проверку, запуск, выключение и ошибку с безопасным кодом', () => {
    const tor = useTorStore()
    const menu = useTorControls(vi.fn(), vi.fn())
    tor.routePending = true
    expect(menu.statusLine.value).toContain('torStatusChecking')
    tor.enabled = true
    tor.routePending = false
    expect(menu.variant.value).toBe('busy')
    expect(menu.statusLine.value).toContain('torStatusStarting')
    tor.status = 'ready'
    expect(menu.variant.value).toBe('ready')
    tor.routePending = true
    tor.disabling = true
    expect(menu.statusLine.value).toContain('torStatusStopping')
    expect(menu.variant.value).toBe('busy')
    tor.failRoute('window')
    expect(menu.statusLine.value).toContain('tor_window')
    tor.routeProblem = null
    tor.errorCode = 'process_exited'
    expect(menu.statusLine.value).toContain('tor_process_exited')
  })

  it('повторно запрашивает согласие v4, отмена не запускает Tor', async () => {
    localStorage.setItem('tor:seen-consent:v3', '1')
    const enable = vi.spyOn(useTorStore(), 'enable')
    const ask = vi.fn((options) => options.onCancel())
    const menu = useTorControls(vi.fn(), ask)
    await menu.onToggleSwitch()
    expect(ask.mock.calls[0]?.[0].content).toContain('torLimits')
    expect(enable).not.toHaveBeenCalled()
    expect(localStorage.getItem('tor:seen-consent:v4')).toBeNull()
  })

  it('предупреждает об открытой форме в одном окне с согласием и учитывает отмену', async () => {
    const open = vi.spyOn(miniAppsBridge, 'hasOpenFrames').mockReturnValue(true)
    const tor = useTorStore()
    const enable = vi.spyOn(tor, 'enable').mockResolvedValue(undefined)
    const ask = vi.fn((options) => options.onCancel())
    const menu = useTorControls(vi.fn(), ask)
    try {
      await menu.onToggleSwitch()
      expect(ask).toHaveBeenCalledTimes(1)
      expect(ask.mock.calls[0]?.[0].content).toContain('torLimits')
      expect(ask.mock.calls[0]?.[0].content).toContain('torChangeWarning')
      localStorage.setItem('tor:seen-consent:v4', '1')
      await menu.onToggleSwitch()
      expect(ask).toHaveBeenCalledTimes(2)
      expect(ask.mock.calls[1]?.[0].content).toContain('torChangeWarning')
      expect(enable).not.toHaveBeenCalled()
    } finally {
      enable.mockRestore()
      open.mockRestore()
    }
  })
})
