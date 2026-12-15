import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { i18n, setI18nLocale } from '@/i18n'
import AudioCallControl from './audio-call-control.vue'

const roomId = '!chat:example.test'
const calls = reactive({
  mode: 'request' as string | null,
  action: () => calls.mode,
  peer: () => ({ mine: calls.mode === 'pending' || calls.mode === 'dial' }),
  recording: false,
  retryBlocks: vi.fn(),
  dial: vi.fn(),
  permission: vi.fn(),
})
vi.mock('@/features/messenger/store/audio-call-store', () => ({ useAudioCallStore: () => calls }))

let w: VueWrapper<InstanceType<typeof AudioCallControl>>
const phone = () => w.get('[data-testid="chat-phone"]')
beforeAll(() => setI18nLocale('ru'))
beforeEach(() => {
  vi.clearAllMocks()
  calls.mode = 'request'
  calls.recording = false
  w = mount(AudioCallControl, {
    props: { roomId },
    global: {
      plugins: [i18n],
      stubs: { UiPortal: { template: '<div><slot /></div>' } },
      provide: { theme: {} },
    },
  })
})
afterEach(() => w.unmount())

it.each([
  ['request', 'Запросить звонки', 'request'],
  ['pending', 'Отозвать разрешение', 'revoke'],
  ['allow', 'Разрешить звонки', 'allow'],
  ['allow', 'Отклонить', 'decline'],
])('трубка в режиме %s ждет выбора "%s"', async (mode, label, action) => {
  calls.mode = mode
  await nextTick()
  await phone().trigger('click')
  expect(calls.permission).not.toHaveBeenCalled()
  const dialog = w.get('[role="dialog"]')
  await dialog
    .findAll('button')
    .find((button) => button.text() === label)!
    .trigger('click')
  expect(calls.permission).toHaveBeenCalledExactlyOnceWith(roomId, action)
  expect(calls.dial).not.toHaveBeenCalled()
})

it('после ответа на другом устройстве не звонит сам и не показывает старый запрос', async () => {
  await phone().trigger('click')
  calls.mode = 'dial'
  await nextTick()
  expect(w.find('[data-state="open"]').exists()).toBe(false)
  expect(calls.dial).not.toHaveBeenCalled()
  expect(phone().attributes('aria-label')).toBe('Позвонить')
  await phone().trigger('click')
  expect(calls.dial).toHaveBeenCalledExactlyOnceWith(roomId)
})

it('во время записи звонок недоступен, а разрешение по-прежнему можно отозвать', async () => {
  calls.mode = 'dial'
  calls.recording = true
  await nextTick()
  expect(phone().attributes('disabled')).toBeDefined()
  w.vm.showAccess()
  await nextTick()
  await w.get('.ui-modal__footer button').trigger('click')
  expect(calls.permission).toHaveBeenCalledExactlyOnceWith(roomId, 'revoke')
  expect(calls.dial).not.toHaveBeenCalled()
  calls.mode = null
  await nextTick()
  expect(w.find('[data-testid="chat-phone"]').exists()).toBe(false)
})

it('оставляет результат частичной записи в диалоге и повторяет сохранение с проверкой версии', async () => {
  const retry = { choice: 'allow', version: { permission: 'granted' } }
  calls.permission.mockImplementationOnce(async () => {
    calls.mode = 'dial'
    return { message: 'accessOn', retry }
  })
  calls.mode = 'allow'
  await nextTick()
  await phone().trigger('click')
  await w
    .get('[role="dialog"]')
    .findAll('button')
    .find((b) => b.text() === 'Разрешить звонки')!
    .trigger('click')
  await nextTick()
  expect(w.get('[role="alert"]').text()).toContain('Ваше разрешение действует')
  await w
    .get('[role="dialog"]')
    .findAll('button')
    .find((b) => b.text() === 'Повторить')!
    .trigger('click')
  expect(calls.permission).toHaveBeenLastCalledWith(roomId, 'allow', retry)
  expect(calls.dial).not.toHaveBeenCalled()
})

it('offers a block list retry without granting access or dialing', async () => {
  calls.mode = 'checkBlocks'
  await nextTick()
  await phone().trigger('click')
  expect(w.get('[role="dialog"]').text()).toContain('списка блокировок')
  await w.get('.ui-modal__footer button').trigger('click')
  expect(calls.retryBlocks).toHaveBeenCalledOnce()
  expect(calls.permission).not.toHaveBeenCalled()
  expect(calls.dial).not.toHaveBeenCalled()
})
