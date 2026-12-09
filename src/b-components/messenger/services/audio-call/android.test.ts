import { effectScope, ref } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { useAndroidCallOutputs, useAndroidCallService } from './android'

const plugin = vi.hoisted(() => ({
  startActive: vi.fn(),
  stopActive: vi.fn(),
  addListener: vi.fn(),
  openOutputs: vi.fn(),
  closeOutputs: vi.fn(),
  selectOutput: vi.fn(),
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android', isPluginAvailable: () => true },
  registerPlugin: () => plugin,
}))

afterEach(() => vi.restoreAllMocks())

it('releases a pending service on cancellation and ignores its late failure', async () => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  let reject!: () => void
  plugin.startActive
    .mockReturnValueOnce(new Promise((_, no) => (reject = no)))
    .mockResolvedValue(undefined)
  plugin.stopActive.mockResolvedValue(undefined)
  const id = ref<string | null>(null)
  const scope = effectScope()
  const unavailable = scope.run(() => useAndroidCallService(id))!
  expect(plugin.startActive).not.toHaveBeenCalled()
  id.value = 'first'
  id.value = null
  expect(plugin.stopActive).toHaveBeenCalledTimes(1)
  id.value = 'second'
  reject()
  await flushPromises()
  expect(unavailable.value).toBe(false)
  expect(plugin.startActive).toHaveBeenCalledTimes(2)
  scope.stop()
  expect(plugin.stopActive).toHaveBeenCalledTimes(2)
})

it('retries a rejected foreground start after returning to the activity', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  plugin.startActive.mockClear().mockRejectedValueOnce(Error()).mockResolvedValue(undefined)
  plugin.stopActive.mockClear().mockResolvedValue(undefined)
  const id = ref<string | null>(null)
  const scope = effectScope()
  const unavailable = scope.run(() => useAndroidCallService(id))!
  id.value = 'call'
  expect(plugin.startActive).not.toHaveBeenCalled()
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(unavailable.value).toBe(true)
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(unavailable.value).toBe(false)
  scope.stop()
  expect(plugin.stopActive).toHaveBeenCalledTimes(1)
})

it('shows the device reported by Android after a switch or unplug and drops old call events', async () => {
  const state = (session: string, selected: string) => ({
    session,
    interrupted: false,
    selected,
    outputs: [
      { id: '1', kind: 'earpiece' },
      { id: '2', kind: 'wired' },
    ],
  })
  const remove = vi.fn().mockResolvedValue(undefined)
  let notify!: (value: ReturnType<typeof state>) => void
  plugin.addListener.mockImplementation(async (_, listener) => {
    notify = listener
    return { remove }
  })
  plugin.openOutputs.mockImplementation(async ({ session }) => state(session, '1'))
  plugin.closeOutputs.mockResolvedValue(undefined)
  plugin.selectOutput.mockResolvedValue(state('first', '1'))
  const id = ref<string | null>('first')
  const scope = effectScope()
  const route = scope.run(() => useAndroidCallOutputs(id))!
  await flushPromises()
  await route.select('2')
  expect(route.selected.value).toBe('1')
  notify(state('first', '2'))
  expect(route.selected.value).toBe('2')
  notify({ ...state('first', '1'), outputs: [{ id: '1', kind: 'earpiece' }] })
  expect(route.selected.value).toBe('1')
  expect(route.outputs.value).toHaveLength(1)
  plugin.selectOutput.mockRejectedValueOnce(Error())
  await route.select('2')
  expect(route.failed.value).toBe(true)
  notify({ ...state('first', '1'), interrupted: true })
  expect(route.interrupted.value).toBe(true)
  const attempts = plugin.selectOutput.mock.calls.length
  await route.select('2')
  expect(plugin.selectOutput).toHaveBeenCalledTimes(attempts)
  const oldListener = notify
  id.value = 'second'
  await flushPromises()
  oldListener({ ...state('first', '2'), interrupted: true })
  expect(route.interrupted.value).toBe(false)
  expect(route.selected.value).toBe('1')
  expect(route.failed.value).toBe(false)
  expect(plugin.closeOutputs).toHaveBeenCalledWith({ session: 'first' })
  scope.stop()
  expect(remove).toHaveBeenCalledTimes(2)
})

it('does not open Android routing if the call ends while the listener is registering', async () => {
  let registered!: (handle: { remove: () => Promise<void> }) => void
  const remove = vi.fn().mockResolvedValue(undefined)
  plugin.addListener.mockImplementationOnce(() => new Promise((resolve) => (registered = resolve)))
  plugin.closeOutputs.mockResolvedValue(undefined)
  plugin.openOutputs.mockClear()
  const scope = effectScope()
  const id = ref<string | null>('short-call')
  scope.run(() => useAndroidCallOutputs(id))
  id.value = null
  registered({ remove })
  await flushPromises()
  expect(remove).toHaveBeenCalledOnce()
  expect(plugin.openOutputs).not.toHaveBeenCalled()
  scope.stop()
})
