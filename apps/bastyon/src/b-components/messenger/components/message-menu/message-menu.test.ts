// Меню сообщения: «⋯», правая кнопка мыши и долгое нажатие открывают одно и
// то же меню — реакции, «Ответить», «Копировать текст / ссылку / выделенное»,
// «Скачать», «Выбрать», «Удалить». Лента и сообщения настоящие, стор подменён.

import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { i18n, setI18nLocale } from '@/i18n'
import { resetLayersForTests } from '@/services/layer-stack'

const mocks = vi.hoisted(() => ({
  store: null as unknown as Record<string, unknown>,
  copy: vi.fn(async (_text: string) => true),
  download: vi.fn(async (_url: string, _name?: string) => 'saved' as const),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

vi.mock('@/features/messenger/store', () => ({ useMessengerStore: () => mocks.store }))
vi.mock('@/helpers/common/clipboard', () => ({ copyText: mocks.copy }))
vi.mock('@/helpers/common/download-media', () => ({ downloadMedia: mocks.download }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: mocks.toast }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => ({ push: vi.fn() }),
}))

import type { Message } from '@/features/messenger/types'
import MessageList from '../message-list/message-list.vue'
import {
  useMessageSelection,
  type MessageSelection,
} from '@/features/messenger/room/use-message-selection'

const ALICE = '@alice:host'

function msg(id: string, text: string, over: Partial<Message> = {}): Message {
  return {
    id,
    chatId: '!room:host',
    senderId: ALICE,
    text,
    timestamp: Date.now(),
    read: true,
    status: 'read',
    ...over,
  }
}

let wrapper: VueWrapper | null = null
let selection: MessageSelection

function render(messages: Message[]) {
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: page }],
  })
  selection = useMessageSelection()
  wrapper = mount(MessageList, {
    props: { messages, selection },
    attachTo: document.body,
    global: {
      plugins: [i18n, router],
      provide: { theme: {} },
      // Карточка поста и ссылка упоминания ходят в сеть и роутер — здесь ни к чему.
      stubs: { LinkPreview: true, PostEmbed: true, MentionLink: true },
    },
  })
  return wrapper
}

const row = (id: string): HTMLElement =>
  document.querySelector<HTMLElement>(`[data-message-id="${id}"]`)!
const menuEl = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-testid="message-menu"]')
const item = (key: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="message-menu"] [data-key="${key}"]`)
const keys = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('[data-testid="message-menu"] [data-key]')].map(
    (el) => el.dataset.key!
  )

/** Правая кнопка мыши: pointerdown (button 2), потом contextmenu. */
async function rightClick(target: Element, init: MouseEventInit = {}): Promise<MouseEvent> {
  target.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      pointerType: 'mouse',
      button: 2,
    })
  )
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 120,
    clientY: 80,
    ...init,
  })
  target.dispatchEvent(event)
  await wrapper!.vm.$nextTick()
  return event
}

beforeAll(() => setI18nLocale('ru'))

beforeEach(() => {
  setActivePinia(createPinia())
  resetLayersForTests()
  mocks.copy.mockClear()
  mocks.download.mockClear()
  mocks.toast.success.mockClear()
  mocks.toast.error.mockClear()
  mocks.store = reactive({
    currentUser: { id: 'me', name: 'Я' },
    userProfiles: { PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D: { name: 'Алиса' } },
    messages: {},
    activeChatId: '!room:host',
    isFullScreen: true,
    fetchProfiles: vi.fn(),
    canDeleteOthers: vi.fn(() => false),
    sendReaction: vi.fn(),
    deleteMessage: vi.fn(),
    fetchAndDecryptMedia: vi.fn(async () => 'blob:voice'),
  })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('правая кнопка мыши', () => {
  it('открывает меню у курсора вместо системного; метка точки — в ленте', async () => {
    render([msg('$1', 'Привет')])
    const event = await rightClick(row('$1').querySelector('.message-text')!)
    expect(event.defaultPrevented).toBe(true)
    expect(menuEl()).not.toBeNull()
    const list = document.querySelector('[data-testid="message-list"]')!
    expect(list.querySelector('.message-menu-point')).not.toBeNull()
    expect(keys()).toEqual(['reply', 'copy-text', 'share', 'select'])
  })

  it('с Shift, в режиме выделения и в поле — меню системы', async () => {
    render([msg('$1', 'Привет'), msg('$2', 'Ещё')])
    expect((await rightClick(row('$1'), { shiftKey: true })).defaultPrevented).toBe(false)
    expect(menuEl()).toBeNull()

    selection.toggle('$2')
    await wrapper!.vm.$nextTick()
    expect((await rightClick(row('$1'))).defaultPrevented).toBe(false)
    expect(menuEl()).toBeNull()
  })

  it('Esc закрывает меню, метка точки убрана', async () => {
    render([msg('$1', 'Привет')])
    await rightClick(row('$1'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await wrapper!.vm.$nextTick()
    expect(menuEl()).toBeNull()
    expect(document.querySelector('.message-menu-point')).toBeNull()
  })

  it('над полноэкранным мессенджером', async () => {
    render([msg('$1', 'Привет')])
    const shell = document.createElement('div')
    shell.style.position = 'fixed'
    shell.style.zIndex = '2500'
    document.body.append(shell)
    shell.append(wrapper!.element)
    await rightClick(row('$1'))
    expect(Number(menuEl()!.style.zIndex)).toBeGreaterThan(2500)
  })
})

describe('копировать', () => {
  it('текст — с «@имя» вместо адреса упоминания', async () => {
    render([msg('$1', 'Привет, @PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D:Алиса!')])
    await rightClick(row('$1'))
    item('copy-text')!.click()
    await vi.waitFor(() => expect(mocks.copy).toHaveBeenCalled())
    expect(mocks.copy).toHaveBeenCalledWith('Привет, @Алиса!')
    expect(mocks.toast.success).toHaveBeenCalled()
    expect(menuEl()).toBeNull()
  })

  it('ссылку: по которой нажали, а без неё — первую в тексте; пост — адресом https', async () => {
    const post = 'a'.repeat(64)
    render([
      msg('$1', 'Смотри https://example.com/a и https://example.com/b'),
      msg('$2', `bastyon://post?s=${post}`),
    ])
    const links = row('$1').querySelectorAll('a')
    await rightClick(links[1]!)
    item('copy-link')!.click()
    await vi.waitFor(() => expect(mocks.copy).toHaveBeenCalledWith('https://example.com/b'))

    await rightClick(row('$1').querySelector('.message-text')!)
    item('copy-link')!.click()
    await vi.waitFor(() => expect(mocks.copy).toHaveBeenLastCalledWith('https://example.com/a'))

    await rightClick(row('$2'))
    item('copy-link')!.click()
    await vi.waitFor(() =>
      expect(mocks.copy).toHaveBeenLastCalledWith(`https://bastyon.com/post?s=${post}`)
    )
  })

  it('выделенный мышью кусок — отдельным пунктом', async () => {
    render([msg('$1', 'Длинное сообщение с важным словом')])
    const text = row('$1').querySelector('.message-text span')!.firstChild!
    const range = document.createRange()
    range.setStart(text, 20)
    range.setEnd(text, 26)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    await rightClick(row('$1').querySelector('.message-text')!)
    expect(keys()).toContain('copy-selection')
    item('copy-selection')!.click()
    await vi.waitFor(() => expect(mocks.copy).toHaveBeenCalledWith('важным'))
    window.getSelection()!.removeAllRanges()
  })

  it('у голосового текста нет — «Скачать» расшифровывает и сохраняет', async () => {
    render([
      msg('$1', '', {
        type: 'audio',
        url: 'mxc://host/voice',
        info: { mimetype: 'audio/webm' },
        timestamp: new Date(2026, 10, 9, 14, 5).getTime(),
      }),
    ])
    await rightClick(row('$1'))
    expect(keys()).not.toContain('copy-text')
    item('save')!.click()
    await vi.waitFor(() => expect(mocks.download).toHaveBeenCalled())
    expect(mocks.download).toHaveBeenCalledWith('blob:voice', 'voice-2026-11-09_14-05')
  })
})

describe('пункты по правам', () => {
  it('чужое — «Удалить», только если права в комнате позволяют; своё — всегда', async () => {
    render([msg('$1', 'Привет'), msg('$2', 'Моё', { senderId: 'me' })])
    await rightClick(row('$1'))
    expect(keys()).not.toContain('delete')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    ;(mocks.store.canDeleteOthers as ReturnType<typeof vi.fn>).mockReturnValue(true)
    await rightClick(row('$1'))
    expect(keys()).toContain('delete')
    expect(mocks.store.canDeleteOthers).toHaveBeenCalledWith('!room:host')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    ;(mocks.store.canDeleteOthers as ReturnType<typeof vi.fn>).mockReturnValue(false)
    await rightClick(row('$2'))
    expect(keys()).toContain('delete')
  })

  it('реакции — у чужого отправленного; нажатая уходит в чат, меню закрыто', async () => {
    render([msg('$1', 'Привет'), msg('$2', 'Моё', { senderId: 'me' })])
    await rightClick(row('$2'))
    expect(document.querySelector('[data-testid="message-menu-reactions"]')).toBeNull()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

    await rightClick(row('$1'))
    const reactions = document.querySelectorAll<HTMLButtonElement>(
      '[data-testid="message-menu-reactions"] button'
    )
    expect(reactions.length).toBeGreaterThan(0)
    reactions[0]!.click()
    await wrapper!.vm.$nextTick()
    expect(mocks.store.sendReaction).toHaveBeenCalledWith('!room:host', '$1', '👍')
    expect(menuEl()).toBeNull()
  })

  it('«Ответить» отдаёт сообщение наверх', async () => {
    render([msg('$1', 'Привет')])
    await rightClick(row('$1'))
    item('reply')!.click()
    await wrapper!.vm.$nextTick()
    expect((wrapper!.emitted('reply')![0] as [Message])[0].id).toBe('$1')
  })
})

describe('«⋯» и долгое нажатие', () => {
  it('«⋯» открывает то же меню, второе нажатие закрывает', async () => {
    render([msg('$1', 'Привет')])
    const button = row('$1').querySelector<HTMLElement>('[data-testid="message-actions"]')!
    button.click()
    await wrapper!.vm.$nextTick()
    expect(keys()).toEqual(['reply', 'copy-text', 'share', 'select'])
    expect(button.getAttribute('aria-expanded')).toBe('true')
    button.click()
    await wrapper!.vm.$nextTick()
    expect(menuEl()).toBeNull()
  })

  it('пальцем — меню у пузыря, фокус остаётся в поле ввода', async () => {
    vi.useFakeTimers()
    render([msg('$1', 'Привет')])
    const input = document.createElement('textarea')
    document.body.append(input)
    input.focus()
    row('$1').dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerType: 'touch',
        clientX: 5,
        clientY: 5,
      })
    )
    vi.advanceTimersByTime(450)
    await wrapper!.vm.$nextTick()
    expect(menuEl()).not.toBeNull()
    expect(document.querySelector('.message-menu-point')).toBeNull()
    vi.advanceTimersByTime(200)
    expect(document.activeElement).toBe(input)
  })

  it('щелчок, пришедший при отпускании пальца, пункт меню не нажимает', async () => {
    vi.useFakeTimers()
    render([msg('$1', 'Привет')])
    row('$1').dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerType: 'touch',
        clientX: 5,
        clientY: 5,
      })
    )
    vi.advanceTimersByTime(450)
    await wrapper!.vm.$nextTick()
    window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch' }))
    item('copy-text')!.click()
    await wrapper!.vm.$nextTick()
    expect(mocks.copy).not.toHaveBeenCalled()
    expect(menuEl()).not.toBeNull()

    // Следующее касание — уже выбор пункта.
    item('copy-text')!.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })
    )
    item('copy-text')!.click()
    vi.useRealTimers()
    await vi.waitFor(() => expect(mocks.copy).toHaveBeenCalledWith('Привет'))
  })

  it('сообщение удалили — меню закрылось', async () => {
    const messages = reactive([msg('$1', 'Привет')])
    render(messages)
    await rightClick(row('$1'))
    messages[0]!.deleted = { by: 'me', at: Date.now() }
    await wrapper!.vm.$nextTick()
    await wrapper!.vm.$nextTick()
    expect(menuEl()).toBeNull()
  })
})
