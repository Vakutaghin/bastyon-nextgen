// Сведения о приложении для поддержки в переписке: с первой же отрисовки —
// окошко с JSON, а не длинный текст, который потом превращается в окошко.
// Аватар отправителя ведёт в его профиль. Стор мессенджера подменён.

import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, computed } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { i18n, setI18nLocale } from '@/i18n'

const mocks = vi.hoisted(() => ({
  store: null as unknown as Record<string, unknown>,
  query: vi.fn(),
  download: vi.fn(async (_url: string, _name?: string) => 'saved' as const),
}))

vi.mock('@/features/messenger/store', () => ({ useMessengerStore: () => mocks.store }))
vi.mock('@/composables/use-block-explorer-queries', () => ({
  useTransactionDetails: (id: { value: string }) => ({
    isLoading: { value: false },
    isError: { value: false },
    data: computed(() => (id.value ? mocks.query(id.value) : undefined)),
  }),
}))
vi.mock('@/helpers/common/download-media', () => ({ downloadMedia: mocks.download }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => ({ push: vi.fn() }),
}))

import { addressToHex } from '@nextgen/messenger/address-codec'
import type { Message } from '@/features/messenger/types'
import MessageItem from './message-item.vue'

const JSON_TEXT = JSON.stringify({ app: { version: '0.9.5', platform: 'desktop' } }, null, 2)

const ALICE = 'PXXwfNRT7hD6UYeQQMBXSoLsJH4xDdGc4D'

function message(text: string, senderId = '@alice:host'): Message {
  return {
    id: '$1',
    chatId: '!support:host',
    senderId,
    text,
    timestamp: Date.now(),
    read: true,
    status: 'read',
  }
}

function render(text: string, senderId?: string, over: Partial<Message> = {}) {
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/:userName', name: 'profile', component: page },
    ],
  })
  return mount(MessageItem, {
    props: { message: { ...message(text, senderId), ...over } },
    attachTo: document.body,
    global: {
      plugins: [i18n, router],
      provide: { theme: {} },
      stubs: {
        LinkPreview: true,
        PostEmbed: true,
        EntityEmbed: true,
        IpfsFileMessage: true,
        IpfsNameMessage: true,
      },
    },
  })
}

beforeAll(() => setI18nLocale('ru'))

beforeEach(() => {
  setActivePinia(createPinia())
  mocks.store = reactive({
    currentUser: { id: 'me', name: 'Я' },
    userProfiles: {},
    messages: {},
    activeChatId: '!support:host',
    isFullScreen: true,
    fetchProfiles: vi.fn(),
    canDeleteOthers: vi.fn(() => false),
  })
  document.body.innerHTML = ''
})

describe('сведения для поддержки в переписке', () => {
  it('сразу окошко: моноширинный JSON, кнопка копирования, подписи-текста нет', () => {
    const text = [
      'Сведения о приложении для поддержки',
      '```bastyon-report a1b2c3d4 1/1',
      JSON_TEXT,
      '```',
    ].join('\n')
    const w = render(text)
    // Без ожиданий: так выглядит самый первый кадр.
    expect(w.find('.message-text').exists()).toBe(false)
    expect(w.find('pre').text()).toBe(JSON_TEXT)
    expect(w.find('button[aria-label="Скопировать"]').exists()).toBe(true)
    expect(w.text()).not.toContain('bastyon-report')
  })

  it('часть отчёта подписана номером', () => {
    const second = ['Сведения (2/3)', '```bastyon-report a1b2c3d4 2/3', JSON_TEXT, '```'].join('\n')
    expect(render(second).text()).toContain('часть 2 из 3')
  })

  it('обычный текст остаётся текстом', () => {
    const w = render('Привет, у меня не работает голосовой ввод')
    expect(w.find('.message-text').text()).toContain('голосовой ввод')
    expect(w.find('pre').exists()).toBe(false)
  })
})

describe('ссылки в сообщении', () => {
  const post = 'bastyon://post?s=' + 'a'.repeat(64)
  const site = 'https://example.org/article?q=1&lang=ru'
  const file = 'ipfs://sample/file.txt'
  const profile = 'https://bastyon.com/author?address=' + ALICE
  const urls = [post, site, profile, file, ...Array.from({ length: 6 }, (_, i) => site + i)]

  it.each([
    [post, 'post-embed-stub'],
    [site, 'link-preview-stub'],
    [profile, 'entity-embed-stub'],
    [file, 'ipfs-file-message-stub'],
  ])('показывает все десять исходных ссылок и одну карточку под текстом', (first, card) => {
    const ordered = [first!, ...urls.filter((url) => url !== first)]
    const text = '<b>Начало</b> ' + ordered.join(' и ') + '. Конец.'
    const body = render(text).get('.message-text')
    const inline = body.get('.message-inline')
    expect(inline.element.textContent).toBe(text)
    expect(inline.find('b').exists()).toBe(false)
    expect(inline.findAll('a').map((a) => a.text())).toEqual(ordered)
    expect(inline.findAll('a').map((a) => a.attributes('href'))).toEqual(ordered)
    expect(body.findAll('.message-preview')).toHaveLength(1)
    expect(body.get('.message-preview').element.firstElementChild?.localName).toBe(card)
  })

  it('mounts extra cards on demand, keeps text and collapses without losing the first card', async () => {
    const body = render([...urls, site].join(' ')).get('.message-text')
    const button = body.get('button[aria-expanded]')
    expect(button.text()).toContain('(9)')
    const first = body.get('.message-preview').element
    await button.trigger('click')
    expect(button.attributes('aria-expanded')).toBe('true')
    expect(body.findAll('.message-preview')).toHaveLength(10)
    await button.trigger('click')
    expect(body.findAll('.message-preview')).toHaveLength(1)
    expect(body.get('.message-preview').element).toBe(first)
    expect(body.findAll('.message-inline a')).toHaveLength(11)
  })

  const receiptId = 'c'.repeat(64)
  const receipt = 'bastyon://i?stx=' + receiptId + '&node=node.invalid:38081'

  it('показывает сумму и адреса из ответа ноды, сохраняя ссылку', () => {
    mocks.query.mockReturnValue({
      data: [
        {
          type: 1,
          txid: receiptId,
          height: 50,
          vin: [{ address: 'sender' }],
          vout: [{ value: 1.23, scriptPubKey: { addresses: ['recipient'] } }],
        },
      ],
    })
    const body = render(receipt).get('.message-text')
    expect(body.text()).toContain('1.23 PKOIN')
    expect(body.text()).toContain('от sender')
    expect(body.text()).toContain('на recipient')
    expect(body.text()).not.toContain('node.invalid')
    expect(body.get('a').attributes('href')).toBe(receipt)
  })

  it('не загружает данные в Mesh и зашифрованных сообщениях до нажатия', async () => {
    mocks.query.mockClear().mockReturnValue({ data: [{ txid: 'd'.repeat(64), type: 1 }] })
    for (const fields of [{ encrypted: true }, { transport: 'meshcore' }] as const) {
      const body = render(receipt, undefined, fields).get('.message-text')
      expect(mocks.query).not.toHaveBeenCalled()
      await body.get('button').trigger('click')
      expect(mocks.query).toHaveBeenCalledWith(receiptId)
      expect(body.text()).toContain('Транзакция не найдена')
      mocks.query.mockClear()
    }
  })

  it('при отключенных превью сокращает ссылку без запроса к ноде', () => {
    useAppPreferencesStore().linkPreviews = false
    mocks.query.mockClear()
    const body = render(receipt).get('.message-text')
    expect(body.get('a').text()).toBe('Транзакция cccccccc…cccccc')
    expect(body.get('a').attributes('href')).toBe(receipt)
    expect(body.find('.message-preview').exists()).toBe(false)
    expect(mocks.query).not.toHaveBeenCalled()
  })

  it('отключение предпросмотра оставляет адрес на месте', () => {
    useAppPreferencesStore().linkPreviews = false
    const body = render(post).get('.message-text')
    expect(body.get('a').text()).toBe(post)
    expect(body.find('.message-preview').exists()).toBe(false)
  })

  it('внешняя ссылка в шифрованном чате и первая ссылка без превью остаются текстом ссылки', () => {
    for (const [url, encrypted] of [
      [site, true],
      ['ftp://example.org/file', false],
    ] as const) {
      const body = render(url + ' ' + post, undefined, { encrypted }).get('.message-text')
      expect(body.find('a').attributes('href')).toBe(url)
      expect(body.find('.message-preview').exists()).toBe(false)
    }
  })
})

describe('аватар отправителя', () => {
  it('ведёт в профиль собеседника', () => {
    const w = render('Привет', `@${addressToHex(ALICE)}:matrix.pocketnet.app`)
    const link = w.get(`a[href="/${ALICE}"]`)
    expect(link.attributes('aria-label')).toMatch(/^Открыть профиль: /)
  })

  it('не из Bastyon — аватар без ссылки', () => {
    expect(render('Привет').find('a[aria-label^="Открыть профиль"]').exists()).toBe(false)
  })
})

describe('«⋯» у сообщения', () => {
  it('просит ленту открыть меню у этой кнопки; с клавиатуры — с фокусом в меню', async () => {
    const w = render('Привет')
    const button = w.get('[data-testid="message-actions"]')
    expect(button.attributes('aria-haspopup')).toBe('menu')
    await button.trigger('click', { detail: 1 })
    const [message, request] = w.emitted('menu')![0] as [
      Message,
      { anchor: HTMLElement; keyboard: boolean },
    ]
    expect(message.id).toBe('$1')
    expect(request.anchor).toBe(button.element)
    expect(request.keyboard).toBe(false)

    await button.trigger('click', { detail: 0 })
    expect((w.emitted('menu')![1] as [Message, { keyboard: boolean }])[1].keyboard).toBe(true)
  })

  it('открытое меню видно по кнопке', async () => {
    const w = render('Привет')
    await w.setProps({ menuOpen: true })
    expect(w.get('[data-testid="message-actions"]').attributes('aria-expanded')).toBe('true')
  })

  it('неотправленный текст: «⋯» есть — его можно скопировать', () => {
    const w = render('Черновик', 'me', { id: 'temp-1', status: 'sending' })
    expect(w.find('[data-testid="message-actions"]').exists()).toBe(true)
  })

  it('сообщение есть только на устройстве — значок с объяснением', () => {
    const w = render('Старое', undefined, { archived: true, localOnly: true })
    const mark = w.get('[data-testid="local-only-mark"]')
    expect(mark.attributes('title')).toContain('на сервере сообщения уже нет')
  })
})

describe('цитата ответа', () => {
  const ORIGINAL: Message = { ...message('Летим в июле'), id: '$orig' }

  function reply(props: Record<string, unknown> = {}, original: Message = ORIGINAL) {
    mocks.store.messages = { '!support:host': [original] }
    const page = { render: () => null }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: page }],
    })
    return mount(MessageItem, {
      props: { message: { ...message('Отлично'), id: '$r', replyTo: { id: '$orig' } }, ...props },
      attachTo: document.body,
      global: { plugins: [i18n, router], provide: { theme: {} }, stubs: { LinkPreview: true } },
    })
  }

  it('ведёт к исходному сообщению: щелчок, Enter и пробел', async () => {
    const w = reply({ quoteLink: true })
    const quote = w.get('[data-testid="reply-quote"]')
    expect(quote.attributes('role')).toBe('button')
    expect(quote.attributes('tabindex')).toBe('0')
    expect(quote.attributes('title')).toBe('К исходному сообщению')
    await quote.trigger('click')
    await quote.trigger('keydown', { key: 'Enter' })
    await quote.trigger('keydown', { key: ' ' })
    expect(w.emitted('open-reply')).toHaveLength(3)
    expect((w.emitted('open-reply')![0]![0] as Message).id).toBe('$r')
  })

  it('исходное удалено, лента не умеет или идёт выделение — цитата не ссылка', async () => {
    const deleted = { ...ORIGINAL, deleted: { by: '@alice:host', at: 2 } }
    const cases: [Record<string, unknown>, Message][] = [
      [{ quoteLink: true }, deleted],
      [{}, ORIGINAL],
      [{ quoteLink: true, selecting: true }, ORIGINAL],
    ]
    for (const [props, original] of cases) {
      const w = reply(props, original)
      const quote = w.get('[data-testid="reply-quote"]')
      expect(quote.attributes('role')).toBeUndefined()
      await quote.trigger('click')
      expect(w.emitted('open-reply')).toBeUndefined()
      w.unmount()
    }
  })

  it('к сообщению перешли — подсвечено', () => {
    const w = render('Привет', undefined)
    expect(w.find('.flash').exists()).toBe(false)
    const flashed = mount(MessageItem, {
      props: { message: message('Привет'), flash: true },
      global: { plugins: [i18n], provide: { theme: {} }, stubs: { LinkPreview: true } },
    })
    expect(flashed.find('.flash').exists()).toBe(true)
  })
})

describe('правка', () => {
  it('исправленное подписано «изменено», время правки — в подсказке', () => {
    const edited = render('новое', '@alice:host', { editedAt: Date.UTC(2026, 10, 25, 7, 5) })
    const mark = edited.get('[data-testid="edited-mark"]')
    expect(mark.text()).toBe('изменено')
    expect(mark.attributes('title')).toMatch(/^Изменено 25 ноября/)
    expect(render('как было').find('[data-testid="edited-mark"]').exists()).toBe(false)
  })
})
